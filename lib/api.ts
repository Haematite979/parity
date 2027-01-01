import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getEnv } from "./db";
import { getSessionUser, type SessionUser } from "./auth";
import { getDb } from "./db";
import { roomMembers, rooms } from "./db/schema";
import { and, eq } from "drizzle-orm";

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

export const badRequest = (error: string) => json({ error }, 400);
export const unauthorized = () => json({ error: "Sign in required" }, 401);
export const forbidden = (error = "Not a member of this room") => json({ error }, 403);
export const notFound = (error = "Room not found") => json({ error }, 404);
export const conflict = (error: string) => json({ error }, 409);

export async function requireUser(request: Request): Promise<SessionUser | Response> {
  const user = await getSessionUser(request);
  if (!user) return unauthorized();
  return user;
}

export interface RoomMembership {
  room: typeof rooms.$inferSelect;
  member: typeof roomMembers.$inferSelect | null;
}

export async function getRoomWithMembership(
  codeOrId: { code?: string; id?: string },
  userId: string
): Promise<RoomMembership | null> {
  const db = getDb();
  const room = codeOrId.code
    ? (await db.select().from(rooms).where(eq(rooms.code, codeOrId.code)).limit(1))[0]
    : (await db.select().from(rooms).where(eq(rooms.id, codeOrId.id!)).limit(1))[0];
  if (!room) return null;
  const member = (
    await db
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, userId)))
      .limit(1)
  )[0];
  return { room, member: member ?? null };
}

/** Fire the RoomDO: bump listeners via broadcast + optionally set the turn alarm. */
export async function notifyRoom(
  roomId: string,
  payload: { rev?: number; kind?: string },
  alarmAt?: number
): Promise<void> {
  try {
    const stub = getEnv().ROOM_DO.get(getEnv().ROOM_DO.idFromName(roomId));
    await stub.fetch(
      new Request("https://do/notify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, alarmAt }),
      })
    );
  } catch {
    // DO notify is best-effort; clients also poll /sync as a fallback.
  }
}

/**
 * Build a DO notifier that is SAFE to call after the response ends: the env
 * binding and stub are captured while the request context (AsyncLocalStorage)
 * is still alive — getCloudflareContext() inside a waitUntil callback throws.
 */
export function makeRoomNotifier(roomId: string): (rev: number, alarmAt?: number) => Promise<void> {
  const env = getEnv();
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
  return async (rev, alarmAt) => {
    try {
      await stub.fetch(
        new Request("https://do/notify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ rev, alarmAt, kind: "pipeline" }),
        })
      );
    } catch {
      // best-effort; clients also poll /sync
    }
  };
}

/**
 * Run async work after the response is sent. Uses waitUntil on Workers (keeps
 * the isolate alive for the AI job); falls back to fire-and-forget in dev.
 */
export function runInBackground(fn: () => Promise<void>): void {
  try {
    const ctx = getCloudflareContext()?.ctx;
    if (ctx?.waitUntil) {
      ctx.waitUntil(fn());
      return;
    }
  } catch {
    // fall through to fire-and-forget
  }
  void fn();
}
