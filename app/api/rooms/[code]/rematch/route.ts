import { getDb } from "@/lib/db";
import { rooms, roomMembers } from "@/lib/db/schema";
import { requireUser, notFound, forbidden, conflict, json } from "@/lib/api";
import { generateRoomCode } from "@/lib/rooms";
import { eq, and } from "drizzle-orm";

// Rematch: clone a finished debate's settings into a fresh lobby, re-seating
// both debaters with their original sides (fresh coin toss on ready).
export async function POST(request: Request, ctx: { params: Promise<{ code: string }> }) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const { code } = await ctx.params;
  const db = getDb();
  const room = (
    await db.select().from(rooms).where(eq(rooms.code, code.toUpperCase())).limit(1)
  )[0];
  if (!room) return notFound();

  const members = await db
    .select()
    .from(roomMembers)
    .where(and(eq(roomMembers.roomId, room.id)));
  const me = members.find((m) => m.userId === user.id);
  if (!me) return forbidden();
  if (room.status !== "finished") return conflict("The debate is not finished yet");
  if (me.role === "spectator") return forbidden("Only debaters can start a rematch");

  const debaters = members.filter((m) => m.role === "for" || m.role === "against");
  if (debaters.length !== 2) return conflict("Original debaters are missing");

  const now = Date.now();
  const id = crypto.randomUUID();
  for (let attempt = 0; attempt < 6; attempt++) {
    const newCode = generateRoomCode();
    try {
      await db.insert(rooms).values({
        id,
        code: newCode,
        topic: room.topic,
        createdBy: user.id,
        rounds: room.rounds,
        turnSeconds: room.turnSeconds,
        charLimit: room.charLimit,
        status: "lobby",
        currentTurn: 0,
        rev: 1,
        createdAt: now,
        updatedAt: now,
      });
      for (const d of debaters) {
        await db.insert(roomMembers).values({
          roomId: id,
          userId: d.userId,
          role: d.role,
          ready: false,
          joinedAt: now,
        });
      }
      return json({ code: newCode }, 201);
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      if (/UNIQUE constraint failed.*rooms\.code/.test(msg)) continue;
      throw e;
    }
  }
  return json({ error: "Could not allocate a room code" }, 500);
}
