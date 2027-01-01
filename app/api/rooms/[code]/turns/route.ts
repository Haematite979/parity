import { getDb } from "@/lib/db";
import { rooms, rateLimits, aiJobs } from "@/lib/db/schema";
import { requireUser, badRequest, notFound, json, notifyRoom, runInBackground, makeRoomNotifier } from "@/lib/api";
import { submitTurn } from "@/lib/debate";
import { moderateDebateText } from "@/lib/ai/moderation";
import { processFactCheck, processRoundJudge, processTurnFallacies } from "@/lib/ai/pipeline";
import { eq } from "drizzle-orm";

const SUBMIT_COOLDOWN_MS = 2000;

// Submit the active turn. Server-authoritative: validates side, phase,
// char limit, deadline and moderation before inserting and advancing.
export async function POST(request: Request, ctx: { params: Promise<{ code: string }> }) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const { code } = await ctx.params;
  const body = (await request.json().catch(() => null)) as { content?: string } | null;
  if (!body || typeof body.content !== "string") return badRequest("content is required");

  const db = getDb();
  const room = (
    await db.select().from(rooms).where(eq(rooms.code, code.toUpperCase())).limit(1)
  )[0];
  if (!room) return notFound();

  // 1 successful submission per 2s per player per room. The cooldown anchors
  // to the last SUCCESSFUL submit -- rejected attempts (validation, moderation)
  // must not eat it.
  const key = `submit:${user.id}:${room.id}`;
  const last = (
    await db.select().from(rateLimits).where(eq(rateLimits.key, key)).limit(1)
  )[0];
  if (last && Date.now() - last.windowStart < SUBMIT_COOLDOWN_MS) {
    return json({ error: "Slow down — one turn submission every 2s" }, 429);
  }

  const notify = (rev: number, alarmAt?: number) => notifyRoom(room.id, { rev, kind: "turn_submitted" }, alarmAt);

  // Pre-submit moderation (fail-open until the real provider is wired in Stage 3).
  const moderation = await moderateDebateText(body.content);
  if (moderation.flagged) {
    await db.insert(aiJobs).values({
      id: crypto.randomUUID(),
      roomId: room.id,
      turnId: null,
      type: "moderation",
      status: "done",
      attempts: 1,
      error: moderation.reason ?? "flagged",
      createdAt: Date.now(),
      finishedAt: Date.now(),
    });
    await db.update(rooms).set({ rev: room.rev + 1, updatedAt: Date.now() }).where(eq(rooms.id, room.id));
    await notifyRoom(room.id, { rev: room.rev + 1, kind: "moderation_reject" });
    return json({ error: "Turn rejected by moderation", reason: moderation.reason }, 422);
  }

  const result = await submitTurn(db, room.id, user.id, body.content, notify);
  if (!result.ok) {
    return json({ error: result.error }, result.status as 400 | 403 | 404 | 409);
  }

  // Success anchors the cooldown.
  await db
    .insert(rateLimits)
    .values({ key, windowStart: Date.now(), count: 1 })
    .onConflictDoUpdate({ target: rateLimits.key, set: { windowStart: Date.now(), count: 1 } });

  // Kick off the AI jobs in the background (waitUntil on Workers).
  // The notifier captures the DO stub now -- request-scoped env access is dead
  // inside waitUntil callbacks.
  const turnId = result.turn!.id;
  const turnRound = result.turn!.round;
  const turnNumber = result.turn!.turnNumber;
  const pipelineNotify = makeRoomNotifier(room.id);
  runInBackground(() => processFactCheck(db, room.id, turnId, pipelineNotify));
  runInBackground(() => processTurnFallacies(db, room.id, turnId, pipelineNotify));
  if (turnNumber % 2 === 0) {
    // Round complete (both sides submitted) -> judge the round.
    runInBackground(() => processRoundJudge(db, room.id, turnRound, pipelineNotify));
  }

  return json(
    {
      turn: result.turn,
      room: {
        code: result.room!.code,
        status: result.room!.status,
        currentTurn: result.room!.currentTurn,
        activeSide: result.room!.activeSide,
        turnDeadlineAt: result.room!.turnDeadlineAt,
        rev: result.room!.rev,
      },
    },
    201
  );
}
