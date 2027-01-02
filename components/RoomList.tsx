"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ParityMark from "@/components/ParityMark";

export interface RoomItem {
  code: string;
  topic: string;
  status: string;
  rounds: number;
  role: string;
  createdAt: number;
  day: string;
  myResult?: "win" | "loss" | "draw" | null;
  opponent?: string | null;
  myScore?: number | null;
  oppScore?: number | null;
}

const statusState: Record<string, string> = {
  lobby: "idle",
  active: "verified",
  finished: "unverified",
  aborted: "contradicted",
};

const resultState: Record<string, string> = {
  win: "verified",
  loss: "unverified",
  draw: "checking",
};

type Filter = "all" | "live" | "finished";

export default function RoomList({ rooms }: { rooms: RoomItem[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const counts = useMemo(
    () => ({
      all: rooms.length,
      live: rooms.filter((r) => r.status === "lobby" || r.status === "active").length,
      finished: rooms.filter((r) => r.status === "finished").length,
    }),
    [rooms]
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms.filter((r) => {
      if (filter === "live" && r.status !== "lobby" && r.status !== "active") return false;
      if (filter === "finished" && r.status !== "finished") return false;
      if (!q) return true;
      return (
        r.topic.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        (r.opponent ?? "").toLowerCase().includes(q)
      );
    });
  }, [rooms, query, filter]);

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

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "live", label: "Live" },
    { key: "finished", label: "Finished" },
  ];

  return (
    <div>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search topic, code, or opponent"
          aria-label="Search debates"
          className="block h-10 w-full rounded-md border border-[var(--border-control)] bg-[var(--bg-canvas)] px-3 text-[14px] text-[var(--text-primary)] outline-none transition-colors duration-150 placeholder:text-[var(--text-muted)] hover:border-[var(--text-primary)] focus:border-[var(--text-primary)] sm:max-w-xs"
        />
        <div
          className="inline-flex w-fit shrink-0 rounded-md border border-[var(--border-hairline)] p-0.5"
          role="tablist"
          aria-label="Filter debates"
        >
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.04em] transition-colors duration-150 ${
                filter === f.key
                  ? "bg-[var(--ink-strong)] text-[var(--ink-on-strong)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {f.label} <span className="tabular-nums opacity-70">{counts[f.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-raised)] px-6 py-10 text-center">
          <p className="text-[15px] font-medium text-[var(--text-primary)]">
            No debates match your search
          </p>
          <p className="max-w-[36ch] text-sm leading-relaxed text-[var(--text-secondary)]">
            Try another word, or clear the filter to see every room.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
            className="mt-1 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-primary)] underline decoration-1 underline-offset-2"
          >
            Clear search and filter
          </button>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)]">
          {visible.map((r) => (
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
                    {r.opponent && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="normal-case">vs @{r.opponent}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{r.day}</span>
                  </p>
                </div>
                {r.myResult && (
                  <span className="hidden shrink-0 flex-col items-end sm:flex">
                    {r.myScore != null && r.oppScore != null && (
                      <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
                        {r.myScore.toFixed(1)}–{r.oppScore.toFixed(1)}
                      </span>
                    )}
                    <span className="status-pill" data-state={resultState[r.myResult]}>
                      {r.myResult}
                    </span>
                  </span>
                )}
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
      )}
    </div>
  );
}
