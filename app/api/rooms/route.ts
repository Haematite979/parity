import { getDb } from "@/lib/db";
import { rooms, roomMembers } from "@/lib/db/schema";
import { requireUser, json, badRequest } from "@/lib/api";
import { generateRoomCode, validateRoomSettings, type Side } from "@/lib/rooms";
import { rateLimit } from "@/lib/ratelimit";
import { eq, inArray } from "drizzle-orm";

// Create a room
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return badRequest("Invalid JSON body");
  const err = validateRoomSettings(body);
  if (err) return badRequest(err);

  // 10 rooms per hour per user (creation spam guard; rematch shares the budget).
  const allowed = await rateLimit(getDb(), `create-room:${user.id}`, 60 * 60 * 1000, 10);
  if (!allowed) return json({ error: "Room creation limit reached (10 per hour)" }, 429);

  const db = getDb();
  const now = Date.now();
  const id = crypto.randomUUID();
  const side = body.side as Side;

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateRoomCode();
    try {
      await db.insert(rooms).values({
        id,
        code,
        topic: (body.topic as string).trim(),
        createdBy: user.id,
        rounds: Number(body.rounds),
        turnSeconds: Number(body.turnSeconds),
        charLimit: Number(body.charLimit),
        status: "lobby",
        currentTurn: 0,
        rev: 1,
        createdAt: now,
        updatedAt: now,
      });
      await db
        .insert(roomMembers)
        .values({ roomId: id, userId: user.id, role: side, ready: false, joinedAt: now });
      return json({ id, code }, 201);
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      if (/UNIQUE constraint failed.*rooms\.code/.test(msg)) continue; // code collision, retry
      throw e;
    }
  }
  return json({ error: "Could not allocate a room code" }, 500);
}

// List my rooms
export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  const db = getDb();
  const memberships = await db
    .select()
    .from(roomMembers)
    .where(eq(roomMembers.userId, user.id));
  const roomIds = memberships.map((m) => m.roomId);
  const roomRows = roomIds.length
    ? await db.select().from(rooms).where(inArray(rooms.id, roomIds))
    : [];
  const roomById = new Map(roomRows.map((r) => [r.id, r]));
  const list = memberships
    .map((m) => ({ room: roomById.get(m.roomId), role: m.role }))
    .filter((x): x is { room: typeof rooms.$inferSelect; role: string } => !!x.room)
    .sort((a, b) => b.room.createdAt - a.room.createdAt)
    .slice(0, 50);
  return json({
    rooms: list.map(({ room, role }) => ({
      code: room.code,
      topic: room.topic,
      status: room.status,
      rounds: room.rounds,
      role,
      createdAt: room.createdAt,
    })),
  });
}
