import { eq } from "drizzle-orm";
import type { Db } from "./db";
import { rateLimits } from "./db/schema";

/**
 * Fixed-window rate limit backed by D1. Returns false when over the limit.
 * Keys look like "submit:<userId>:<roomId>".
 */
export async function rateLimit(
  db: Db,
  key: string,
  windowMs: number,
  max: number
): Promise<boolean> {
  const now = Date.now();
  const row = (await db.select().from(rateLimits).where(eq(rateLimits.key, key)).limit(1))[0];

  if (!row || now - row.windowStart >= windowMs) {
    await db
      .insert(rateLimits)
      .values({ key, windowStart: now, count: 1 })
      .onConflictDoUpdate({ target: rateLimits.key, set: { windowStart: now, count: 1 } });
    return true;
  }
  if (row.count >= max) return false;
  await db.update(rateLimits).set({ count: row.count + 1 }).where(eq(rateLimits.key, key));
  return true;
}
