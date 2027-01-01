import { getDb } from "@/lib/db";
import { rooms, roomMembers } from "@/lib/db/schema";
import { requireUser, badRequest, notFound, conflict, json, notifyRoom } from "@/lib/api";
import { eq, and } from "drizzle-orm";

type Role = "for" | "against" | "spectator";

// Join a room: claim a free debater seat or join as spectator
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const body = (await request.json().catch(() => null)) as { code?: string; role?: string } | null;
  if (!body?.code || !body.role) return badRequest("code and role are required");
  const role = body.role as Role;
  if (role !== "for" && role !== "against" && role !== "spectator")
    return badRequest("Invalid role");

  const db = getDb();
  const room = (
    await db.select().from(rooms).where(eq(rooms.code, body.code.toUpperCase())).limit(1)
  )[0];
  if (!room) return notFound();

  const existing = (
    await db
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, user.id)))
      .limit(1)
  )[0];
  if (existing) return json({ roomId: room.id, role: existing.role, alreadyMember: true });

  if (role !== "spectator" && room.status !== "lobby")
    return conflict("Debate already started");

  if (role !== "spectator") {
    const seat = (
      await db
        .select()
        .from(roomMembers)
        .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.role, role)))
        .limit(1)
    )[0];
    if (seat) return conflict("That seat is already taken");
  }

  try {
    await db
      .insert(roomMembers)
      .values({ roomId: room.id, userId: user.id, role, ready: false, joinedAt: Date.now() });
  } catch (e) {
    const msg = String((e as Error).message ?? e);
    if (msg.includes("UNIQUE")) return conflict("That seat is already taken");
    throw e;
  }

  const rev = room.rev + 1;
  await db.update(rooms).set({ rev, updatedAt: Date.now() }).where(eq(rooms.id, room.id));
  await notifyRoom(room.id, { rev, kind: "member_joined" });
  return json({ roomId: room.id, role }, 200);
}
