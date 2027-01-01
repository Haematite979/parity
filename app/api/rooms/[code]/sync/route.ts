import { getDb } from "@/lib/db";
import { rooms, roomMembers, user, turns, aiJobs, verdictChallenges } from "@/lib/db/schema";
import { requireUser, notFound, forbidden, json, notifyRoom } from "@/lib/api";
import { buildTurnPlan, type Side } from "@/lib/rooms";
import { enforceTurnTimeout } from "@/lib/debate";
import { loadClaimsForRoom, failStaleJobs } from "@/lib/ai/pipeline";
import { eq, inArray, and } from "drizzle-orm";

// Snapshot endpoint: clients poll this (or get pushed by the RoomDO and then fetch).
// Returns the full small room state when the revision changed.
// Also piggybacks turn-deadline enforcement (any open client self-heals the room)
// and the AI job watchdog (stuck jobs -> failed -> retryable).
export async function GET(request: Request, ctx: { params: Promise<{ code: string }> }) {
  const sessionUser = await requireUser(request);
  if (sessionUser instanceof Response) return sessionUser;

  const { code } = await ctx.params;
  const db = getDb();
  let room = (
    await db.select().from(rooms).where(eq(rooms.code, code.toUpperCase())).limit(1)
  )[0];
  if (!room) return notFound();

  const member = (
    await db
      .select()
      .from(roomMembers)
      .where(eq(roomMembers.userId, sessionUser.id))
      .then((all) => all.filter((m) => m.roomId === room!.id))
  )[0];
  if (!member) return forbidden();

  // Deadline piggyback (belt-and-braces alongside the DO alarm).
  if (
    room.status === "active" &&
    room.turnDeadlineAt &&
    room.turnDeadlineAt <= Date.now()
  ) {
    const notify = (rev: number) => notifyRoom(room!.id, { rev, kind: "turn_timeout" });
    await enforceTurnTimeout(db, room.id, notify);
    room = (await db.select().from(rooms).where(eq(rooms.id, room.id)).limit(1))[0];
  }
  // Watchdog piggyback: AI jobs stuck running -> failed -> retryable.
  {
    const notify = (rev: number) => notifyRoom(room!.id, { rev, kind: "watchdog" });
    await failStaleJobs(db, room.id, notify);
    room = (await db.select().from(rooms).where(eq(rooms.id, room.id)).limit(1))[0];
  }

  const clientRev = Number(new URL(request.url).searchParams.get("rev") ?? "0");
  if (clientRev === room.rev) return json({ rev: room.rev, changed: false });

  const allMembers = await db
    .select()
    .from(roomMembers)
    .where(eq(roomMembers.roomId, room.id));
  const userIds = allMembers.map((m) => m.userId);
  const users = userIds.length
    ? await db
        .select({ id: user.id, username: user.username })
        .from(user)
        .where(inArray(user.id, userIds))
    : [];
  const nameById = new Map(users.map((u) => [u.id, u.username]));

  const turnRows = await db
    .select()
    .from(turns)
    .where(eq(turns.roomId, room.id))
    .orderBy(turns.turnNumber);

  const [claimViews, jobs, myChallenges] = await Promise.all([
    loadClaimsForRoom(db, room.id),
    db
      .select({
        id: aiJobs.id,
        turnId: aiJobs.turnId,
        type: aiJobs.type,
        status: aiJobs.status,
        error: aiJobs.error,
      })
      .from(aiJobs)
      .where(eq(aiJobs.roomId, room.id)),
    db
      .select()
      .from(verdictChallenges)
      .where(and(eq(verdictChallenges.roomId, room.id), eq(verdictChallenges.userId, sessionUser.id))),
  ]);

  const firstTurn = room.starterSide
    ? buildTurnPlan(room.rounds, room.starterSide as Side)[0]
    : null;

  return json({
    rev: room.rev,
    changed: true,
    room: {
      id: room.id,
      code: room.code,
      topic: room.topic,
      rounds: room.rounds,
      turnSeconds: room.turnSeconds,
      charLimit: room.charLimit,
      status: room.status,
      currentTurn: room.currentTurn,
      activeSide: room.activeSide,
      starterSide: room.starterSide,
      winnerSide: room.winnerSide,
      turnDeadlineAt: room.turnDeadlineAt,
    },
    members: allMembers.map((m) => ({
      role: m.role,
      username: nameById.get(m.userId) ?? "unknown",
      ready: m.ready,
    })),
    me: {
      role: member.role,
      ready: member.ready,
      username: sessionUser.username,
      challengesLeft: Math.max(0, 1 - myChallenges.length),
    },
    firstTurn,
    turns: turnRows.map((t) => ({
      id: t.id,
      turnNumber: t.turnNumber,
      round: t.round,
      phase: t.phase,
      side: t.side,
      username: t.timedOut ? null : (nameById.get(t.userId) ?? "unknown"),
      content: t.content,
      timedOut: t.timedOut,
      createdAt: t.createdAt,
    })),
    claims: claimViews,
    jobs: jobs.map((j) => ({ ...j, turnId: j.turnId ?? null })),
    scores: [],
  });
}
