"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import DebateRoom from "./DebateRoom";
import ResultsScreen from "./ResultsScreen";
import ReportDialog from "./ReportDialog";

interface SyncSnapshot {
  rev: number;
  changed: boolean;
  room: {
    id: string;
    code: string;
    topic: string;
    rounds: number;
    turnSeconds: number;
    charLimit: number;
    status: string;
    currentTurn: number;
    activeSide: string | null;
    starterSide: string | null;
    turnDeadlineAt: number | null;
  };
  members: { role: string; username: string; ready: boolean }[];
  me: { role: string; ready: boolean };
  firstTurn: { turnNumber: number; round: number; phase: string; side: string } | null;
  turns: unknown[];
}

const roleSideCls: Record<string, string> = {
  for: "border-sky-500/60 bg-sky-500/5",
  against: "border-rose-500/60 bg-rose-500/5",
  spectator: "border-slate-700 bg-slate-900/60",
};

export default function RoomLobby({ code }: { code: string }) {
  const [snap, setSnap] = useState<SyncSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const revRef = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/rooms/${code}/sync?rev=${revRef.current}`);
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? `Sync failed (${res.status})`);
        return;
      }
      const data = (await res.json()) as SyncSnapshot;
      revRef.current = data.rev;
      setSnap((prev) => (data.changed || !prev ? data : prev));
      setError(null);
    } catch {
      // transient network error; next poll retries
    }
  }, [code]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, [refresh]);

  async function claim(role: "for" | "against" | "spectator") {
    setBusy(true);
    try {
      await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, role }),
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleReady() {
    if (!snap) return;
    setBusy(true);
    try {
      const res = await fetch("/api/rooms/ready", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roomId: snap.room.id }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Ready toggle failed");
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (error && !snap) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-rose-400">{error}</p>
      </main>
    );
  }
  if (!snap) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center text-slate-500">
        Loading room…
      </main>
    );
  }

  const { room, members, me } = snap;
  const started = room.status !== "lobby";

  // Finished: results screen (breakdown, verdict stats, rematch).
  if (room.status === "finished") {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <header className="mb-6 flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
              Room {room.code}
            </p>
            <h1 className="mt-1 text-2xl font-bold leading-snug">{room.topic}</h1>
          </div>
          <ReportDialog code={room.code} />
        </header>
        <ResultsScreen code={room.code} />
      </main>
    );
  }

  // Active: hand over to the live debate view.
  if (started) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <header className="mb-6 flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
              Room {room.code}
            </p>
            <h1 className="mt-1 text-2xl font-bold leading-snug">{room.topic}</h1>
          </div>
          <ReportDialog code={room.code} />
        </header>
        <DebateRoom code={room.code} />
      </main>
    );
  }

  const seatFor = members.find((m) => m.role === "for");
  const seatAgainst = members.find((m) => m.role === "against");
  const spectators = members.filter((m) => m.role === "spectator");
  const isDebater = me.role === "for" || me.role === "against";

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
          Room {room.code}
        </p>
        <h1 className="mt-1 text-2xl font-bold leading-snug">{room.topic}</h1>
        <p className="mt-2 text-sm text-slate-400">
          {room.rounds} round{room.rounds > 1 ? "s" : ""} · {room.turnSeconds}s per turn ·{" "}
          {room.charLimit} char limit
        </p>
      </header>

      <div className="mb-6 flex items-center gap-2">
        <input
          readOnly
          value={room.code}
          className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-center font-mono text-lg tracking-widest"
        />
        <button
          onClick={() => {
            navigator.clipboard?.writeText(`${location.origin}/room/${room.code}`);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm transition hover:border-sky-500 hover:text-sky-300"
        >
          {copied ? "Copied!" : "Copy invite"}
        </button>
        <span className="ml-auto rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-slate-300">
          {started ? room.status : "lobby"}
        </span>
      </div>

      <section className="mb-6 grid gap-3 sm:grid-cols-2">
        <div className={`rounded-2xl border p-4 ${roleSideCls.for}`}>
          <p className="text-xs font-semibold uppercase tracking-widest text-sky-400">For</p>
          <p className="mt-1 font-bold">{seatFor ? `@${seatFor.username}` : "Open seat"}</p>
          {seatFor && (
            <p className="mt-1 text-xs text-slate-400">
              {seatFor.ready ? "Ready" : "Not ready"}
            </p>
          )}
          {!seatFor && me.role !== "against" && (
            <button
              onClick={() => claim("for")}
              disabled={busy}
              className="mt-3 rounded-lg border border-sky-500/60 px-3 py-2 text-sm font-semibold text-sky-300 transition hover:bg-sky-500/10 disabled:opacity-50"
            >
              Argue FOR
            </button>
          )}
        </div>
        <div className={`rounded-2xl border p-4 ${roleSideCls.against}`}>
          <p className="text-xs font-semibold uppercase tracking-widest text-rose-400">Against</p>
          <p className="mt-1 font-bold">
            {seatAgainst ? `@${seatAgainst.username}` : "Open seat"}
          </p>
          {seatAgainst && (
            <p className="mt-1 text-xs text-slate-400">
              {seatAgainst.ready ? "Ready" : "Not ready"}
            </p>
          )}
          {!seatAgainst && me.role !== "for" && (
            <button
              onClick={() => claim("against")}
              disabled={busy}
              className="mt-3 rounded-lg border border-rose-500/60 px-3 py-2 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/10 disabled:opacity-50"
            >
              Argue AGAINST
            </button>
          )}
        </div>
      </section>

      {!started && isDebater && (
        <button
          onClick={toggleReady}
          disabled={busy}
          className={`mb-6 w-full rounded-2xl px-4 py-4 text-lg font-bold transition disabled:opacity-50 ${
            me.ready
              ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              : "bg-slate-800 text-slate-200 hover:bg-slate-700"
          }`}
        >
          {me.ready ? "Ready — waiting for opponent…" : "I'm ready"}
        </button>
      )}

      {!started && me.role === "none" && (
        <button
          onClick={() => claim("spectator")}
          disabled={busy}
          className="mb-6 w-full rounded-2xl border border-slate-700 px-4 py-4 font-semibold transition hover:border-slate-500 disabled:opacity-50"
        >
          Join as spectator
        </button>
      )}

      {spectators.length > 0 && (
        <p className="mb-6 text-sm text-slate-500">
          Spectators: {spectators.map((s) => `@${s.username}`).join(", ")}
        </p>
      )}

      {error && <p className="text-sm text-rose-400">{error}</p>}
      <p className="text-xs text-slate-600">
        Live sync: WebSocket push with polling fallback.
      </p>
    </main>
  );
}
