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
import { cardClass, pageClass, eyebrowClass } from "@/components/ui";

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
    <main className={pageClass}>
      <header className="mb-8 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <ParityMark size={20} decorative />
          <h1 className="text-[18px] font-semibold leading-none tracking-[-0.03em]">
            parity
          </h1>
          <p className="truncate font-mono text-[12px] text-[var(--text-muted)]">
            @{session.username}
          </p>
        </div>
        <SignOutButton />
      </header>

      <section className={`${cardClass} mb-6`}>
        <p className={`${eyebrowClass} mb-4`}>New debate</p>
        <CreateRoomForm />
      </section>

      <section className="mb-8">
        <JoinByCode />
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold leading-[1.4] tracking-[-0.01em]">
          My debates
        </h2>
        <RoomList rooms={myRooms} />
      </section>
    </main>
  );
}
