import { getDb } from "@/lib/db";
import { claims, rooms, roomMembers, verdictChallenges } from "@/lib/db/schema";
import { requireUser, notFound, forbidden, conflict, json, notifyRoom, runInBackground, makeRoomNotifier } from "@/lib/api";
import { processRecheck } from "@/lib/ai/pipeline";
import { eq, and } from "drizzle-orm";

// Challenge a verdict: one per player per debate (DB unique constraint).
// Triggers a fresh re-check of that single claim.
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const { id } = await ctx.params;
  const db = getDb();
  const claim = (await db.select().from(claims).where(eq(claims.id, id)).limit(1))[0];
  if (!claim) return notFound();

  const room = (await db.select().from(rooms).where(eq(rooms.id, claim.roomId)).limit(1))[0];
  if (!room) return notFound();

  const member = (
    await db
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, user.id)))
      .limit(1)
  )[0];
  if (!member) return forbidden();
  if (member.role === "spectator") return forbidden("Spectators cannot challenge verdicts");
  if (claim.status !== "done" || !claim.verdict) {
    return conflict("Verdict is not final yet");
  }
  if (claim.challenged) return conflict("This verdict was already challenged");

  const used = await db
    .select()
    .from(verdictChallenges)
    .where(and(eq(verdictChallenges.roomId, room.id), eq(verdictChallenges.userId, user.id)));
  if (used.length >= 1) {
    return conflict("You have already used your one challenge this debate");
  }

  try {
    await db.insert(verdictChallenges).values({
      id: crypto.randomUUID(),
      roomId: room.id,
      claimId: claim.id,
      userId: user.id,
      createdAt: Date.now(),
    });
  } catch {
    return conflict("You have already used your one challenge this debate");
  }

  await db
    .update(claims)
    .set({ challenged: true, status: "checking" })
    .where(eq(claims.id, claim.id));

  const fresh = (await db.select().from(rooms).where(eq(rooms.id, room.id)).limit(1))[0];
  const rev = fresh.rev + 1;
  await db.update(rooms).set({ rev, updatedAt: Date.now() }).where(eq(rooms.id, room.id));
  const notify = (r: number) => notifyRoom(room.id, { rev: r, kind: "recheck" });
  await notify(rev);

  const pipelineNotify = makeRoomNotifier(room.id);
  runInBackground(() => processRecheck(db, room.id, claim.id, pipelineNotify));
  return json({ ok: true, claimId: claim.id });
}
