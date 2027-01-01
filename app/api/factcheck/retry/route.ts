import { getDb } from "@/lib/db";
import { aiJobs, claims, roomMembers, rooms } from "@/lib/db/schema";
import { requireUser, badRequest, notFound, forbidden, conflict, json, notifyRoom, runInBackground, makeRoomNotifier } from "@/lib/api";
import { processFactCheck } from "@/lib/ai/pipeline";
import { rateLimit } from "@/lib/ratelimit";
import { and, desc, eq, inArray } from "drizzle-orm";

const MAX_RETRIES_PER_ROOM_10MIN = 3;

// Manual retry of a failed fact-check job for a turn (3 per room per 10 min).
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const body = (await request.json().catch(() => null)) as { turnId?: string } | null;
  if (!body?.turnId) return badRequest("turnId is required");

  const db = getDb();
  const anyClaim = (
    await db.select().from(claims).where(eq(claims.turnId, body.turnId)).limit(1)
  )[0];
  if (!anyClaim) return notFound("No claims for this turn");
  const roomId = anyClaim.roomId;

  const room = (await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1))[0];
  if (!room) return notFound();

  const member = (
    await db
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, user.id)))
      .limit(1)
  )[0];
  if (!member) return forbidden();
  if (member.role === "spectator") return forbidden("Spectators cannot retry fact-checks");

  const allowed = await rateLimit(db, `retry:${roomId}`, 10 * 60 * 1000, MAX_RETRIES_PER_ROOM_10MIN);
  if (!allowed) {
    return json({ error: "Retry limit reached for this room (3 per 10 minutes)" }, 429);
  }

  const job = (
    await db
      .select()
      .from(aiJobs)
      .where(and(eq(aiJobs.turnId, body.turnId), eq(aiJobs.type, "factcheck")))
      .orderBy(desc(aiJobs.createdAt))
      .limit(1)
  )[0];
  if (!job) return notFound("No fact-check job for this turn");
  if (job.status === "running" || job.status === "queued") {
    return conflict("Fact-check is still in progress");
  }

  // Reset failed claims back to checking; rerun grants fresh attempts.
  const failed = await db
    .select({ id: claims.id })
    .from(claims)
    .where(and(eq(claims.turnId, body.turnId), eq(claims.status, "failed")));
  if (failed.length) {
    await db
      .update(claims)
      .set({ status: "checking" })
      .where(inArray(claims.id, failed.map((f) => f.id)));
  }

  const fresh = (await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1))[0];
  const rev = fresh.rev + 1;
  await db.update(rooms).set({ rev, updatedAt: Date.now() }).where(eq(rooms.id, roomId));
  const notify = (r: number) => notifyRoom(roomId, { rev: r, kind: "factcheck_retry" });
  await notify(rev);

  const pipelineNotify = makeRoomNotifier(roomId);
  runInBackground(() => processFactCheck(db, roomId, body.turnId!, pipelineNotify, job.id, 1));
  return json({ ok: true, jobId: job.id });
}
