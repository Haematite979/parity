// Fact-check pipeline: turn -> claims -> per-claim search + verdicts.
// Runs via waitUntil (or fire-and-forget in dev). Every claim mutation bumps
// the room rev so clients receive verdicts as they arrive. Never throws to the
// caller; failures land in ai_jobs with auto-retry (x2) and a watchdog.
import { drizzle } from "drizzle-orm/d1";
import { eq, and, inArray, lt } from "drizzle-orm";
import { turns, claims, aiJobs, rooms } from "../db/schema";
import { getProvider, normalizeClaim, MAX_CLAIMS_PER_TURN, type Verdict, type VerdictResult, type VerifyOptions } from "./index";
import type { Db } from "../db";

const MAX_ATTEMPTS = 3; // 1 initial + 2 auto-retries
const WATCHDOG_MS = 3 * 60 * 1000;

export type NotifyFn = (rev: number, alarmAt?: number) => Promise<void> | void;

async function bumpRoomRev(db: Db, roomId: string): Promise<number> {
  const room = (await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1))[0];
  if (!room) return 0;
  const rev = room.rev + 1;
  await db.update(rooms).set({ rev, updatedAt: Date.now() }).where(eq(rooms.id, roomId));
  return rev;
}

/** Verify ONE claim with search; enforce the no-source hard rule; persist. */
async function verifySingleClaim(
  db: Db,
  roomId: string,
  claimId: string,
  notify: NotifyFn,
  opts?: VerifyOptions
): Promise<boolean> {
  const provider = getProvider();
  const claim = (await db.select().from(claims).where(eq(claims.id, claimId)).limit(1))[0];
  if (!claim) return false;

  try {
    const query = await provider.buildSearchQuery(claim.claimText);
    const evidence = await provider.search(query);
    const verdict = await provider.verifyClaim(claim.claimText, evidence, opts);

    // HARD RULE: true/false/misleading require retrieved sources.
    const forcedUnverifiable =
      verdict.verdict !== "unverifiable" && verdict.sources.length === 0;
    const finalVerdict: VerdictResult = forcedUnverifiable
      ? {
          verdict: "unverifiable",
          reason: "No source could be retrieved to support a stronger label.",
          sources: [],
          relevance: verdict.relevance,
        }
      : verdict;

    await db
      .update(claims)
      .set({
        verdict: finalVerdict.verdict,
        reason: finalVerdict.reason,
        sourcesJson: JSON.stringify(finalVerdict.sources),
        relevance: finalVerdict.relevance ?? claim.relevance,
        status: "done",
      })
      .where(eq(claims.id, claimId));
  } catch {
    await db.update(claims).set({ status: "failed" }).where(eq(claims.id, claimId));
    return false;
  }
  const rev = await bumpRoomRev(db, roomId);
  await notify(rev);
  return true;
}

async function insertJob(
  db: Db,
  roomId: string,
  turnId: string | null,
  type: "factcheck" | "recheck"
): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(aiJobs).values({
    id,
    roomId,
    turnId,
    type,
    status: "running",
    attempts: 1,
    createdAt: Date.now(),
    startedAt: Date.now(),
  });
  return id;
}

/**
 * Full fact-check pass over a turn: extract claims, then verify each.
 * Retries up to MAX_ATTEMPTS on unexpected failures (extraction errors etc.).
 */
export async function processFactCheck(
  db: Db,
  roomId: string,
  turnId: string,
  notify: NotifyFn,
  jobId?: string,
  attempt = 1
): Promise<void> {
  // Every run owns exactly one job row (created here if none was passed).
  const effectiveJobId = jobId ?? (await insertJob(db, roomId, turnId, "factcheck"));
  const job = (await db.select().from(aiJobs).where(eq(aiJobs.id, effectiveJobId)).limit(1))[0]!;
  await db
    .update(aiJobs)
    .set({ status: "running", attempts: attempt, startedAt: Date.now() })
    .where(eq(aiJobs.id, job.id));

  try {
    const turn = (await db.select().from(turns).where(eq(turns.id, turnId)).limit(1))[0];
    if (!turn) throw new Error("turn not found");

    // Prior claims in this debate (for duplicate detection).
    const roomTurns = await db
      .select({ id: turns.id, turnNumber: turns.turnNumber })
      .from(turns)
      .where(eq(turns.roomId, roomId));
    const earlierTurnIds = roomTurns
      .filter((t) => t.turnNumber < turn.turnNumber)
      .map((t) => t.id);
    const priorClaims = earlierTurnIds.length
      ? await db
          .select({ claimText: claims.claimText })
          .from(claims)
          .where(inArray(claims.turnId, earlierTurnIds))
      : [];
    const priorIndex = new Set(priorClaims.map((c) => normalizeClaim(c.claimText)));

    // ---- Step A: claim extraction ----
    const provider = getProvider();
    const extracted = await provider.extractClaims(turn.content ?? "", [...priorIndex]);

    if (extracted.length === 0) {
      if (job) {
        await db.update(aiJobs).set({ status: "done", finishedAt: Date.now() }).where(eq(aiJobs.id, job.id));
      }
      const rev = await bumpRoomRev(db, roomId);
      await notify(rev);
      return;
    }

    for (const c of extracted.slice(0, MAX_CLAIMS_PER_TURN)) {
      await db.insert(claims).values({
        id: crypto.randomUUID(),
        turnId,
        roomId,
        claimText: c.claimText.slice(0, 500),
        checkable: c.checkable,
        kind: c.kind,
        status: c.checkable ? "checking" : "done",
        relevance: c.relevance,
        duplicateOf: null, // resolved below (need claim id)
        createdAt: Date.now(),
      });
    }

    // Link duplicates to their original claim (same room, earlier turns).
    const inserted = await db.select().from(claims).where(eq(claims.turnId, turnId));
    if (earlierTurnIds.length) {
      const earlier = await db
        .select({ id: claims.id, claimText: claims.claimText })
        .from(claims)
        .where(inArray(claims.turnId, earlierTurnIds));
      const byNorm = new Map(earlier.map((c) => [normalizeClaim(c.claimText), c.id]));
      for (const c of inserted) {
        const origId = byNorm.get(normalizeClaim(c.claimText));
        if (origId) {
          await db.update(claims).set({ duplicateOf: origId }).where(eq(claims.id, c.id));
        }
      }
    }
    void priorIndex; // prior set already provided to the extraction prompt

    let rev = await bumpRoomRev(db, roomId);
    await notify(rev);

    // ---- Step B: per-claim verify in parallel ----
    const checkable = inserted.filter((c) => c.checkable);
    await Promise.allSettled(
      checkable.map((claim) =>
        verifySingleClaim(db, roomId, claim.id, notify, { isRecheck: false })
      )
    );

    if (job) {
      await db.update(aiJobs).set({ status: "done", finishedAt: Date.now(), error: null }).where(eq(aiJobs.id, job.id));
    }
    rev = await bumpRoomRev(db, roomId);
    await notify(rev);
  } catch (e) {
    const err = ((e as Error).message ?? String(e)).slice(0, 500);
    if (attempt < MAX_ATTEMPTS) {
      if (job) {
        await db.update(aiJobs).set({ status: "queued", error: err }).where(eq(aiJobs.id, job.id));
      }
      await processFactCheck(db, roomId, turnId, notify, job?.id, attempt + 1);
      return;
    }
    if (job) {
      await db
        .update(aiJobs)
        .set({ status: "failed", error: err, finishedAt: Date.now() })
        .where(eq(aiJobs.id, job.id));
    }
    const pending = await db
      .select({ id: claims.id })
      .from(claims)
      .where(and(eq(claims.turnId, turnId), eq(claims.status, "checking")));
    if (pending.length) {
      await db
        .update(claims)
        .set({ status: "failed" })
        .where(inArray(claims.id, pending.map((p) => p.id)));
    }
    const rev = await bumpRoomRev(db, roomId);
    await notify(rev);
  }
}

/** Challenge re-check: re-verify one specific claim, fresh search. */
export async function processRecheck(
  db: Db,
  roomId: string,
  claimId: string,
  notify: NotifyFn
): Promise<void> {
  const claim = (await db.select().from(claims).where(eq(claims.id, claimId)).limit(1))[0];
  if (!claim) return;
  const jobId = await insertJob(db, roomId, null, "recheck");
  const ok = await verifySingleClaim(db, roomId, claimId, notify, {
    isRecheck: true,
    previousVerdict: (claim.verdict as Verdict | null) ?? null,
  });
  await db
    .update(aiJobs)
    .set({
      status: ok ? "done" : "failed",
      error: ok ? null : "recheck verify failed",
      finishedAt: Date.now(),
    })
    .where(eq(aiJobs.id, jobId));
  const rev = await bumpRoomRev(db, roomId);
  await notify(rev);
}

/** Watchdog: fail jobs stuck in `running` beyond WATCHDOG_MS so users can retry. */
export async function failStaleJobs(db: Db, roomId: string, notify: NotifyFn): Promise<void> {
  const stale = await db
    .select({ id: aiJobs.id })
    .from(aiJobs)
    .where(
      and(
        eq(aiJobs.roomId, roomId),
        eq(aiJobs.status, "running"),
        lt(aiJobs.startedAt, Date.now() - WATCHDOG_MS)
      )
    );
  if (stale.length === 0) return;
  await db
    .update(aiJobs)
    .set({ status: "failed", error: "watchdog: timed out", finishedAt: Date.now() })
    .where(inArray(aiJobs.id, stale.map((s) => s.id)));
  const rev = await bumpRoomRev(db, roomId);
  await notify(rev);
}

export interface ClaimView {
  id: string;
  turnId: string;
  claimText: string;
  checkable: boolean;
  kind: string | null;
  verdict: string | null;
  reason: string | null;
  sources: { title: string; url: string }[];
  relevance: number | null;
  duplicateOf: string | null;
  status: string;
  challenged: boolean;
}

export async function loadClaimsForRoom(db: Db, roomId: string): Promise<ClaimView[]> {
  const rows = await db.select().from(claims).where(eq(claims.roomId, roomId));
  return rows
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((c) => ({
      id: c.id,
      turnId: c.turnId,
      claimText: c.claimText,
      checkable: c.checkable,
      kind: c.kind,
      verdict: c.verdict,
      reason: c.reason,
      sources: JSON.parse(c.sourcesJson) as { title: string; url: string }[],
      relevance: c.relevance,
      duplicateOf: c.duplicateOf,
      status: c.status,
      challenged: c.challenged,
    }));
}
