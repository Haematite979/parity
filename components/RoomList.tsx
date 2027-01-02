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

const statusState: Record<string, string> = {
  lobby: "idle",
  active: "verified",
  finished: "unverified",
  aborted: "contradicted",
};

export default function RoomList({ rooms }: { rooms: RoomItem[] }) {
  if (rooms.length === 0) {
    return <p className="text-sm text-[var(--text-secondary)]">No debates yet. Create one above.</p>;
  }
  return (
    <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
      {rooms.map((r) => (
        <li key={r.code}>
          <Link
            href={`/room/${r.code}`}
            className="flex items-center justify-between gap-3 px-2 py-3 transition-colors duration-150 hover:bg-[var(--bg-hover)]"
          >
            <div className="min-w-0">
              <p className="truncate text-[15px] font-medium text-[var(--text-primary)]">{r.topic}</p>
              <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                {r.code} · {r.rounds} round{r.rounds > 1 ? "s" : ""} ·{" "}
                {r.role === "spectator" ? "spectator" : `arguing ${r.role.toUpperCase()}`}
              </p>
            </div>
            <span
              className="status-pill shrink-0"
              data-state={statusState[r.status] ?? "idle"}
            >
              {r.status}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
