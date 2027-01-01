import { getDb } from "@/lib/db";
import { rooms, roomMembers, user, turns } from "@/lib/db/schema";
import { requireUser, notFound, forbidden, json, notifyRoom } from "@/lib/api";
import { buildTurnPlan, type Side } from "@/lib/rooms";
import { enforceTurnTimeout } from "@/lib/debate";
import { eq, inArray } from "drizzle-orm";

// Snapshot endpoint: clients poll this (or get pushed by the RoomDO and then fetch).
// Returns the full small room state when the revision changed.
// Also piggybacks turn-deadline enforcement: if the deadline passed, the server
// advances the debate before snapshotting, so any open client self-heals the room.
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
    room = (
      await db.select().from(rooms).where(eq(rooms.id, room.id)).limit(1)
    )[0];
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
    me: { role: member.role, ready: member.ready, username: sessionUser.username },
    firstTurn,
    turns: turnRows.map((t) => ({
      turnNumber: t.turnNumber,
      round: t.round,
      phase: t.phase,
      side: t.side,
      username: t.timedOut ? null : (nameById.get(t.userId) ?? "unknown"),
      content: t.content,
      timedOut: t.timedOut,
      createdAt: t.createdAt,
    })),
    claims: [],
    scores: [],
  });
}
