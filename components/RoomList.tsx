"use client";

import Link from "next/link";

interface RoomItem {
  code: string;
  topic: string;
  status: string;
  rounds: number;
  role: string;
  createdAt: number;
}

const statusCls: Record<string, string> = {
  lobby: "bg-[#282828] text-[#b3b3b3]",
  active: "bg-[#1ed760]/15 text-[#1ed760]",
  finished: "bg-indigo-500/20 text-indigo-300",
  aborted: "bg-rose-500/20 text-rose-300",
};

export default function RoomList({ rooms }: { rooms: RoomItem[] }) {
  if (rooms.length === 0) {
    return <p className="text-sm text-[#b3b3b3]">No debates yet. Create one above.</p>;
  }
  return (
    <ul className="space-y-2">
      {rooms.map((r) => (
        <li key={r.code}>
          <Link
            href={`/room/${r.code}`}
            className="flex items-center justify-between gap-3 rounded-2xl bg-[#181818] px-4 py-3 transition-colors duration-100 hover:bg-[#282828] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <div className="min-w-0">
              <p className="truncate font-bold text-white">{r.topic}</p>
              <p className="text-xs text-[#b3b3b3]">
                {r.code} · {r.rounds} round{r.rounds > 1 ? "s" : ""} ·{" "}
                {r.role === "spectator" ? "spectator" : `arguing ${r.role.toUpperCase()}`}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${statusCls[r.status] ?? statusCls.lobby}`}
            >
              {r.status}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
