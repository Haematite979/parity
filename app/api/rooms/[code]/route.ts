import { getDb } from "@/lib/db";
import { rooms, roomMembers, user } from "@/lib/db/schema";
import { requireUser, notFound, json } from "@/lib/api";
import { eq, inArray } from "drizzle-orm";

// Public room info for the join flow (seats + whether I'm already in).
export async function GET(request: Request, ctx: { params: Promise<{ code: string }> }) {
  const sessionUser = await requireUser(request);
  if (sessionUser instanceof Response) return sessionUser;

  const { code } = await ctx.params;
  const db = getDb();
  const room = (
    await db.select().from(rooms).where(eq(rooms.code, code.toUpperCase())).limit(1)
  )[0];
  if (!room) return notFound();

  const members = await db
    .select()
    .from(roomMembers)
    .where(eq(roomMembers.roomId, room.id));
  const userIds = members.map((m) => m.userId);
  const users = userIds.length
    ? await db
        .select({ id: user.id, username: user.username })
        .from(user)
        .where(inArray(user.id, userIds))
    : [];
  const nameById = new Map(users.map((u) => [u.id, u.username]));

  const seat = (role: string) => {
    const m = members.find((m) => m.role === role);
    return m ? (nameById.get(m.userId) ?? null) : null;
  };

  return json({
    code: room.code,
    topic: room.topic,
    rounds: room.rounds,
    turnSeconds: room.turnSeconds,
    charLimit: room.charLimit,
    status: room.status,
    seats: { for: seat("for"), against: seat("against") },
    spectators: members.filter((m) => m.role === "spectator").map((m) => nameById.get(m.userId) ?? "?"),
    myRole: members.find((m) => m.userId === sessionUser.id)?.role ?? null,
  });
}
