import { getDb } from "@/lib/db";
import { reports, rooms, roomMembers, turns } from "@/lib/db/schema";
import { requireUser, badRequest, notFound, forbidden, json } from "@/lib/api";
import { rateLimit } from "@/lib/ratelimit";
import { eq, and } from "drizzle-orm";

const MAX_REPORTS_PER_USER_PER_HOUR = 5;
const REASONS = ["harassment", "hate", "doxxing", "spam", "other"] as const;

// Report a room (optionally a specific turn). Members only, rate limited.
// Reports are server-only data (no client read policy) — surfaced manually.
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const body = (await request.json().catch(() => null)) as {
    code?: string;
    turnId?: string;
    reason?: string;
    details?: string;
  } | null;
  if (!body?.code || !body.reason) return badRequest("code and reason are required");
  if (!REASONS.includes(body.reason as (typeof REASONS)[number])) {
    return badRequest("Invalid reason");
  }

  const db = getDb();
  const room = (
    await db.select().from(rooms).where(eq(rooms.code, body.code.toUpperCase())).limit(1)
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

  const allowed = await rateLimit(db, `report:${user.id}`, 60 * 60 * 1000, MAX_REPORTS_PER_USER_PER_HOUR);
  if (!allowed) {
    return json({ error: "Report limit reached (5 per hour)" }, 429);
  }

  let reportedUser: string | null = null;
  if (body.turnId) {
    const turn = (
      await db.select().from(turns).where(eq(turns.id, body.turnId)).limit(1)
    )[0];
    if (turn && turn.roomId === room.id) reportedUser = turn.userId;
  }

  await db.insert(reports).values({
    id: crypto.randomUUID(),
    roomId: room.id,
    turnId: body.turnId ?? null,
    reportedUser,
    reporter: user.id,
    reason: body.reason,
    details: (body.details ?? "").slice(0, 1000),
    status: "open",
    createdAt: Date.now(),
  });

  return json({ ok: true }, 201);
}
