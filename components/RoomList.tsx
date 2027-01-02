"use client";

import Link from "next/link";
import ParityMark from "@/components/ParityMark";

interface RoomItem {
  code: string;
  topic: string;
  status: string;
  rounds: number;
  role: string;
  createdAt: number;
  day: string;
}

const statusState: Record<string, string> = {
  lobby: "idle",
  active: "verified",
  finished: "unverified",
  aborted: "contradicted",
};

export default function RoomList({ rooms }: { rooms: RoomItem[] }) {
  if (rooms.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-raised)] px-6 py-12 text-center">
        <ParityMark size={22} decorative style={{ color: "var(--text-muted)" }} />
        <p className="mt-1 text-[15px] font-medium text-[var(--text-primary)]">
          No debates yet
        </p>
        <p className="max-w-[36ch] text-sm leading-relaxed text-[var(--text-secondary)]">
          Create a room above, then share the code with your opponent.
        </p>
      </div>
    );
  }
  return (
    <ul className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)]">
      {rooms.map((r) => (
        <li key={r.code} className="border-b border-[var(--border-hairline)] last:border-b-0">
          <Link
            href={`/room/${r.code}`}
            className="group flex items-center gap-4 px-4 py-3.5 transition-colors duration-150 hover:bg-[var(--bg-hover)]"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium text-[var(--text-primary)]">
                {r.topic}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <span className="text-[var(--text-secondary)]">{r.code}</span>
                <span aria-hidden="true">·</span>
                <span>{r.rounds} round{r.rounds > 1 ? "s" : ""}</span>
                <span aria-hidden="true">·</span>
                <span>{r.role === "spectator" ? "spectator" : `arguing ${r.role.toUpperCase()}`}</span>
                <span aria-hidden="true">·</span>
                <span>{r.day}</span>
              </p>
            </div>
            <span
              className="status-pill shrink-0"
              data-state={statusState[r.status] ?? "idle"}
            >
              {r.status}
            </span>
            <span
              aria-hidden="true"
              className="shrink-0 font-mono text-[14px] leading-none text-[var(--text-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]"
            >
              →
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
