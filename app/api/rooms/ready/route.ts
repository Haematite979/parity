import { getDb } from "@/lib/db";
import { rooms, roomMembers } from "@/lib/db/schema";
import { requireUser, badRequest, notFound, conflict, forbidden, json, notifyRoom } from "@/lib/api";
import { coinTossSide, buildTurnPlan } from "@/lib/rooms";
import { eq, and, ne } from "drizzle-orm";

// Ready up / un-ready. When both debaters are ready: coin toss -> debate starts.
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const body = (await request.json().catch(() => null)) as { roomId?: string } | null;
  if (!body?.roomId) return badRequest("roomId is required");

  const db = getDb();
  const room = (
    await db.select().from(rooms).where(eq(rooms.id, body.roomId)).limit(1)
  )[0];
  if (!room) return notFound();

  const member = (
    await db
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, user.id)))
      .limit(1)
  )[0];
  if (!member) return forbidden();
  if (member.role === "spectator") return forbidden("Spectators cannot ready up");
  if (room.status !== "lobby") return conflict("Debate already started");

  const newReady = !member.ready;
  await db
    .update(roomMembers)
    .set({ ready: newReady })
    .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, user.id)));

  // Every mutation bumps rev so all clients re-sync (the opponent's lobby
  // must see this player's readiness flip without a full refresh).
  let rev = room.rev + 1;
  await db
    .update(rooms)
    .set({ rev, updatedAt: Date.now() })
    .where(eq(rooms.id, room.id));
  await notifyRoom(room.id, { rev, kind: "ready_changed" });

  const debaters = await db
    .select()
    .from(roomMembers)
    .where(and(eq(roomMembers.roomId, room.id), ne(roomMembers.role, "spectator")));

  if (newReady && debaters.length === 2 && debaters.every((d) => d.ready)) {
    const starter = coinTossSide();
    const deadline = Date.now() + room.turnSeconds * 1000;
    const startRev = rev + 1;

    // Compare-and-set: only the request that flips status lobby->active starts the debate.
    const res = await db
      .update(rooms)
      .set({
        status: "active",
        starterSide: starter,
        activeSide: starter,
        currentTurn: 1,
        turnDeadlineAt: deadline,
        rev: startRev,
        updatedAt: Date.now(),
      })
      .where(and(eq(rooms.id, room.id), eq(rooms.status, "lobby")))
      .run();
    const changes = Number(
      (res as unknown as { meta?: { changes?: number } }).meta?.changes ?? 0
    );

    if (changes > 0) {
      const firstTurn = buildTurnPlan(room.rounds, starter)[0];
      await notifyRoom(room.id, { rev: startRev, kind: "debate_started" }, deadline);
      return json({ started: true, starterSide: starter, firstTurn, turnDeadlineAt: deadline, rev: startRev });
    }
    // Lost the race: someone else started. Report authoritative state.
    const fresh = (await db.select().from(rooms).where(eq(rooms.id, room.id)).limit(1))[0];
    return json({
      started: true,
      starterSide: fresh.starterSide,
      firstTurn: fresh.starterSide ? buildTurnPlan(room.rounds, fresh.starterSide as "for" | "against")[0] : null,
      turnDeadlineAt: fresh.turnDeadlineAt,
      rev: fresh.rev,
      raced: true,
    });
  }

  const fresh = (await db.select().from(rooms).where(eq(rooms.id, room.id)).limit(1))[0];
  return json({
    started: fresh.status === "active",
    ready: Object.fromEntries(debaters.map((d) => [d.role, d.ready])),
    rev: fresh.rev,
  });
}
