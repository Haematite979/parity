// Shared debate state machine. Used by route handlers (submit/sync piggyback)
// AND by RoomDO.alarm() — so it must stay free of Next-specific imports.
import { drizzle } from "drizzle-orm/d1";
import { eq, and } from "drizzle-orm";
import { rooms, roomMembers, turns } from "./db/schema";
import { buildTurnPlan, OTHER_SIDE, type Side } from "./rooms";

type Db = ReturnType<typeof drizzle>;

export interface EnforceResult {
  changed: boolean;
  finished?: boolean;
  winnerSide?: Side | null;
  rev?: number;
}

const MAX_TIMEOUT_STREAK = 2;

async function bumpRev(db: Db, roomId: string, fromRev: number): Promise<number> {
  const rev = fromRev + 1;
  await db.update(rooms).set({ rev, updatedAt: Date.now() }).where(eq(rooms.id, roomId));
  return rev;
}

/**
 * Server-authoritative deadline enforcement (compare-and-set).
 * If the active turn's deadline has passed: record a timed-out turn, advance
 * (or forfeit after MAX_TIMEOUT_STREAK consecutive timeouts by one side).
 * Safe to call from many clients concurrently — only the first CAS wins.
 */
export async function enforceTurnTimeout(
  db: Db,
  roomId: string,
  notify?: (rev: number) => Promise<void> | void,
  now = Date.now()
): Promise<EnforceResult> {
  const room = (await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1))[0];
  if (!room) return { changed: false };
  if (room.status !== "active") return { changed: false };
  if (!room.turnDeadlineAt || room.turnDeadlineAt > now) return { changed: false };
  if (!room.starterSide || !room.activeSide) return { changed: false };

  const plan = buildTurnPlan(room.rounds, room.starterSide as Side);
  const turnMeta = plan[room.currentTurn - 1];
  const side = room.activeSide as Side;

  // Record the timed-out turn (unique guard: skip if a row already exists).
  const existing = (
    await db
      .select()
      .from(turns)
      .where(and(eq(turns.roomId, roomId), eq(turns.turnNumber, room.currentTurn)))
      .limit(1)
  )[0];
  if (!existing) {
    await db.insert(turns).values({
      id: crypto.randomUUID(),
      roomId,
      turnNumber: room.currentTurn,
      round: turnMeta?.round ?? Math.ceil(room.currentTurn / 2),
      phase: turnMeta?.phase ?? "rebuttal",
      side,
      userId: "", // no author; resolved in UI as "timed out"
      content: null,
      timedOut: true,
      fallaciesJson: null,
      createdAt: now,
    });
  }

  const streak = JSON.parse(room.timeoutStreakJson) as Record<Side, number>;
  streak[side] = (streak[side] ?? 0) + 1;

  let finished = false;
  let winnerSide: Side | null = null;
  let nextTurn = room.currentTurn + 1;

  if (streak[side] >= MAX_TIMEOUT_STREAK) {
    finished = true;
    winnerSide = OTHER_SIDE[side];
    nextTurn = room.currentTurn;
  } else if (nextTurn > plan.length) {
    finished = true; // last turn timed out and plan complete
    nextTurn = room.currentTurn;
  }

  const rev = room.rev + 1;
  const res = await db
    .update(rooms)
    .set({
      status: finished ? "finished" : "active",
      winnerSide: finished ? winnerSide : null,
      currentTurn: finished ? room.currentTurn : nextTurn,
      activeSide: finished ? null : (plan[nextTurn - 1]?.side ?? null),
      turnDeadlineAt: finished ? null : now + room.turnSeconds * 1000,
      timeoutStreakJson: JSON.stringify(streak),
      rev,
      updatedAt: now,
    })
    .where(and(eq(rooms.id, roomId), eq(rooms.status, "active"), eq(rooms.currentTurn, room.currentTurn)))
    .run();
  const changes = Number((res as unknown as { meta?: { changes?: number } }).meta?.changes ?? 0);
  if (changes === 0) return { changed: false }; // another enforcer won the race

  if (notify) await notify(rev);
  return { changed: true, finished, winnerSide, rev };
}

export interface SubmitResult {
  ok: boolean;
  status: number;
  error?: string;
  turn?: typeof turns.$inferSelect;
  room?: typeof rooms.$inferSelect;
}

/** Validate + insert a turn, then advance the room. Assumes auth/membership already checked. */
export async function submitTurn(
  db: Db,
  roomId: string,
  userId: string,
  rawContent: string,
  notify?: (rev: number, alarmAt?: number) => Promise<void> | void
): Promise<SubmitResult> {
  const room = (await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1))[0];
  if (!room) return { ok: false, status: 404, error: "Room not found" };
  if (room.status !== "active") return { ok: false, status: 409, error: "Debate is not active" };
  if (!room.starterSide) return { ok: false, status: 409, error: "Debate is not active" };

  const plan = buildTurnPlan(room.rounds, room.starterSide as Side);
  const meta = plan[room.currentTurn - 1];
  if (!meta) return { ok: false, status: 409, error: "Debate already complete" };
  if (room.activeSide !== meta.side) {
    // state desync; trust the plan
    await db.update(rooms).set({ activeSide: meta.side }).where(eq(rooms.id, roomId));
  }

  const member = (
    await db
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId)))
      .limit(1)
  )[0];
  if (!member || member.role !== meta.side) {
    return { ok: false, status: 403, error: `It is the ${meta.side.toUpperCase()} side's turn` };
  }

  const content = rawContent.trim();
  if (!content) return { ok: false, status: 400, error: "Turn content is empty" };
  if (content.length > room.charLimit) {
    return { ok: false, status: 400, error: `Turn exceeds the ${room.charLimit} character limit` };
  }

  // Deadline: if this turn already expired, run enforcement; the late submit is rejected.
  const now = Date.now();
  if (room.turnDeadlineAt && now > room.turnDeadlineAt) {
    await enforceTurnTimeout(db, roomId, notify, now);
    return { ok: false, status: 409, error: "Your turn expired before you submitted" };
  }

  const turn = {
    id: crypto.randomUUID(),
    roomId,
    turnNumber: room.currentTurn,
    round: meta.round,
    phase: meta.phase,
    side: meta.side,
    userId,
    content,
    timedOut: false,
    fallaciesJson: null,
    createdAt: now,
  };
  try {
    await db.insert(turns).values(turn);
  } catch {
    return { ok: false, status: 409, error: "This turn was already taken" };
  }

  // Reset the timeout streak for the successful side.
  const streak = JSON.parse(room.timeoutStreakJson) as Record<Side, number>;
  streak[meta.side] = 0;

  const finished = room.currentTurn >= plan.length;
  const nextTurn = room.currentTurn + 1;
  const rev = room.rev + 1;
  const deadline = now + room.turnSeconds * 1000;

  await db
    .update(rooms)
    .set({
      status: finished ? "finished" : "active",
      currentTurn: finished ? room.currentTurn : nextTurn,
      activeSide: finished ? null : (plan[nextTurn - 1]?.side ?? null),
      turnDeadlineAt: finished ? null : deadline,
      starterSide: room.starterSide,
      timeoutStreakJson: JSON.stringify(streak),
      rev,
      updatedAt: now,
    })
    .where(eq(rooms.id, roomId));

  const fresh = (await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1))[0];
  if (notify) await notify(rev, finished ? undefined : deadline);
  return { ok: true, status: 201, turn, room: fresh };
}
