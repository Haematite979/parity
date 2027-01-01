import { getDb, getEnv } from "@/lib/db";
import { rooms } from "@/lib/db/schema";
import { requireUser, notFound, json } from "@/lib/api";
import { eq } from "drizzle-orm";

/**
 * DEV-ONLY test hook: expire the active turn immediately, then fire the DO
 * alarm so the authoritative enforcement path runs end-to-end.
 * Enabled only when DEV_TOOLS is set in the environment (.dev.vars locally).
 */
export async function POST(request: Request) {
  if (getEnv().DEV_TOOLS !== "1") return notFound("Not found");
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const body = (await request.json().catch(() => null)) as { code?: string } | null;
  if (!body?.code) return json({ error: "code is required" }, 400);

  const db = getDb();
  const room = (
    await db.select().from(rooms).where(eq(rooms.code, body.code.toUpperCase())).limit(1)
  )[0];
  if (!room) return notFound();
  if (room.status !== "active") return json({ error: "Debate is not active" }, 409);

  // Backdate the deadline, then poke the alarm to fire immediately.
  await db
    .update(rooms)
    .set({ turnDeadlineAt: Date.now() - 1000, updatedAt: Date.now() })
    .where(eq(rooms.id, room.id));

  const env = getEnv();
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(room.id));
  await stub.fetch(
    new Request("https://do/alarm-test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ alarmMs: 10 }),
    })
  );

  return json({ ok: true, room: room.code });
}
