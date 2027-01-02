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
import { cardClass, eyebrowClass, sectionTitleClass } from "@/components/ui";

// Session-dependent page: never prerender.
export const dynamic = "force-dynamic";

function formatDay(ts: number) {
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function StatTile({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-4 py-3.5">
      <p className={eyebrowClass}>{label}</p>
      <p className="mt-2 font-mono text-[26px] font-semibold leading-none tabular-nums tracking-[-0.02em] text-[var(--text-primary)]">
        {value}
      </p>
      {hint && (
        <p className="mt-1.5 font-mono text-[11px] text-[var(--text-muted)]">{hint}</p>
      )}
    </div>
  );
}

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
      day: formatDay(room.createdAt),
    }));

  const total = myRooms.length;
  const live = myRooms.filter((r) => r.status === "lobby" || r.status === "active").length;
  const finished = myRooms.filter((r) => r.status === "finished").length;
  const arguing = myRooms.filter((r) => r.role === "for" || r.role === "against").length;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
      <header className="mb-10 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <ParityMark size={20} decorative />
          <span className="text-[18px] font-semibold leading-none tracking-[-0.03em]">
            parity
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden font-mono text-[12px] text-[var(--text-muted)] sm:inline">
            @{session.username}
          </span>
          <SignOutButton />
        </div>
      </header>

      <section className="mb-8">
        <p className={eyebrowClass}>Dashboard</p>
        <h1 className="mt-2 max-w-[22ch] text-[30px] font-semibold leading-[1.05] tracking-[-0.03em] text-balance sm:text-[38px]">
          Welcome back,{" "}
          <span className="text-[var(--text-secondary)]">@{session.username}</span>
        </h1>
        <p className="mt-3 max-w-[52ch] text-[15px] leading-relaxed text-[var(--text-secondary)]">
          Start a new debate, join one with a code, or pick up a room below.
        </p>
      </section>

      <section className="mb-8 grid grid-cols-3 gap-3" aria-label="Your activity">
        <StatTile label="Debates" value={total} hint="total rooms" />
        <StatTile label="Live" value={live} hint="lobby or active" />
        <StatTile label="Finished" value={finished} hint={`${arguing} as debater`} />
      </section>

      <div className="mb-10 grid gap-4 lg:grid-cols-5">
        <section className={`${cardClass} lg:col-span-3`}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className={eyebrowClass}>New debate</p>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              pick a side
            </span>
          </div>
          <CreateRoomForm />
        </section>
        <section className="lg:col-span-2">
          <JoinByCode />
        </section>
      </div>

      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className={sectionTitleClass}>My debates</h2>
          <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
            {total} room{total === 1 ? "" : "s"}
          </span>
        </div>
        <RoomList rooms={myRooms} />
      </section>
    </main>
  );
}
