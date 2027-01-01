import { redirect } from "next/navigation";
import { getSessionUserFromHeaders } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { rooms, roomMembers } from "@/lib/db/schema";
import { eq, inArray } from "drizzle-orm";
import CreateRoomForm from "@/components/CreateRoomForm";
import JoinByCode from "@/components/JoinByCode";
import RoomList from "@/components/RoomList";
import SignOutButton from "@/components/SignOutButton";
import ParityMark from "@/components/ParityMark";

// Session-dependent page: never prerender.
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const session = await getSessionUserFromHeaders();
  if (!session) redirect("/login");

  const db = getDb();
  const memberships = await db
    .select()
    .from(roomMembers)
    .where(eq(roomMembers.userId, session.id));
  const roomIds = memberships.map((m) => m.roomId);
  const roomRows = roomIds.length
    ? await db.select().from(rooms).where(inArray(rooms.id, roomIds))
    : [];
  const roomById = new Map(roomRows.map((r) => [r.id, r]));

  const myRooms = memberships
    .map((m) => ({ room: roomById.get(m.roomId), role: m.role }))
    .filter((x): x is { room: typeof rooms.$inferSelect; role: string } => !!x.room)
    .sort((a, b) => b.room.createdAt - a.room.createdAt)
    .slice(0, 50)
    .map(({ room, role }) => ({
      code: room.code,
      topic: room.topic,
      status: room.status,
      rounds: room.rounds,
      role,
      createdAt: room.createdAt,
    }));

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <header className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <ParityMark size={26} style={{ color: "#5eead4" }} decorative />
          <h1 className="text-2xl font-bold">Parity</h1>
          <p className="text-sm text-slate-400">@{session.username}</p>
        </div>
        <SignOutButton />
      </header>

      <section className="mb-8 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">New debate</h2>
        <CreateRoomForm />
      </section>

      <section className="mb-8">
        <JoinByCode />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">My debates</h2>
        <RoomList rooms={myRooms} />
      </section>
    </main>
  );
}
