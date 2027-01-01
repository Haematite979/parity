"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import DebateRoom from "./DebateRoom";
import ResultsScreen from "./ResultsScreen";
import ReportDialog from "./ReportDialog";
import {
  cardClass,
  errorClass,
  eyebrowClass,
  headingClass,
  mutedClass,
  pageClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";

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
  for: "border-sky-500/40 bg-sky-500/5",
  against: "border-rose-500/40 bg-rose-500/5",
  spectator: "border-[#282828] bg-[#181818]",
};

function RoomFrame({ code, topic, children }: { code: string; topic: string; children: React.ReactNode }) {
  return (
    <main className={pageClass}>
      <header className="mb-6 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={eyebrowClass}>Room {code}</p>
          <h1 className={`${headingClass} mt-1`}>{topic}</h1>
        </div>
        <ReportDialog code={code} />
      </header>
      {children}
    </main>
  );
}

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
      <main className={`${pageClass} text-center`}>
        <p className={errorClass}>{error}</p>
      </main>
    );
  }
  if (!snap) {
    return (
      <main className={`${pageClass} text-center`}>
        <p className={mutedClass}>Loading room…</p>
      </main>
    );
  }

  const { room, members, me } = snap;
  const started = room.status !== "lobby";

  // Finished: results screen (breakdown, verdict stats, rematch).
  if (room.status === "finished") {
    return (
      <RoomFrame code={room.code} topic={room.topic}>
        <ResultsScreen code={room.code} />
      </RoomFrame>
    );
  }

  // Active: hand over to the live debate view.
  if (started) {
    return (
      <RoomFrame code={room.code} topic={room.topic}>
        <DebateRoom code={room.code} />
      </RoomFrame>
    );
  }

  const seatFor = members.find((m) => m.role === "for");
  const seatAgainst = members.find((m) => m.role === "against");
  const spectators = members.filter((m) => m.role === "spectator");
  const isDebater = me.role === "for" || me.role === "against";

  return (
    <main className={pageClass}>
      <header className="mb-6">
        <p className={eyebrowClass}>Room {room.code}</p>
        <h1 className={`${headingClass} mt-1`}>{room.topic}</h1>
        <p className={`mt-2 text-sm ${mutedClass}`}>
          {room.rounds} round{room.rounds > 1 ? "s" : ""} · {room.turnSeconds}s per turn ·{" "}
          {room.charLimit} char limit
        </p>
      </header>

      <div className="mb-6 flex items-center gap-2">
        <input
          readOnly
          value={room.code}
          aria-label="Room code"
          className="h-12 w-28 rounded-[4px] bg-[#121212] px-3 text-center font-mono text-lg tracking-widest text-white shadow-[inset_0_0_0_1px_#7c7c7c]"
        />
        <button
          onClick={() => {
            navigator.clipboard?.writeText(`${location.origin}/room/${room.code}`);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className={`${secondaryButtonClass} px-5`}
        >
          {copied ? "Copied!" : "Copy invite"}
        </button>
        <span className="ml-auto rounded-full bg-[#282828] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#b3b3b3]">
          {started ? room.status : "lobby"}
        </span>
      </div>

      <section className="mb-6 grid gap-3 sm:grid-cols-2">
        <div className={`rounded-2xl border p-4 ${roleSideCls.for}`}>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-sky-400">For</p>
          <p className="mt-1 font-bold text-white">
            {seatFor ? `@${seatFor.username}` : "Open seat"}
          </p>
          {seatFor && (
            <p className={`mt-1 text-xs ${seatFor.ready ? "text-[#1ed760]" : "text-[#b3b3b3]"}`}>
              {seatFor.ready ? "Ready" : "Not ready"}
            </p>
          )}
          {!seatFor && me.role !== "against" && (
            <button
              onClick={() => claim("for")}
              disabled={busy}
              className="mt-3 inline-flex h-10 items-center rounded-full border border-sky-500/60 px-4 text-sm font-bold text-sky-300 transition-colors duration-100 hover:bg-sky-500/10 disabled:opacity-30"
            >
              Argue FOR
            </button>
          )}
        </div>
        <div className={`rounded-2xl border p-4 ${roleSideCls.against}`}>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-rose-400">Against</p>
          <p className="mt-1 font-bold text-white">
            {seatAgainst ? `@${seatAgainst.username}` : "Open seat"}
          </p>
          {seatAgainst && (
            <p
              className={`mt-1 text-xs ${seatAgainst.ready ? "text-[#1ed760]" : "text-[#b3b3b3]"}`}
            >
              {seatAgainst.ready ? "Ready" : "Not ready"}
            </p>
          )}
          {!seatAgainst && me.role !== "for" && (
            <button
              onClick={() => claim("against")}
              disabled={busy}
              className="mt-3 inline-flex h-10 items-center rounded-full border border-rose-500/60 px-4 text-sm font-bold text-rose-300 transition-colors duration-100 hover:bg-rose-500/10 disabled:opacity-30"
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
          className={`mb-6 flex h-14 w-full items-center justify-center rounded-full px-6 text-lg font-bold transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
            me.ready
              ? "bg-[#1ed760] text-black enabled:hover:bg-[#3be477] enabled:active:bg-[#1abc54]"
              : "border border-[#7c7c7c] text-white enabled:hover:border-white"
          }`}
        >
          {me.ready ? "Ready — waiting for opponent…" : "I'm ready"}
        </button>
      )}

      {!started && me.role === "none" && (
        <button onClick={() => claim("spectator")} disabled={busy} className={`${secondaryButtonClass} mb-6 w-full`}>
          Join as spectator
        </button>
      )}

      {spectators.length > 0 && (
        <div className={`${cardClass} mb-6 py-4`}>
          <p className={`text-sm ${mutedClass}`}>
            Spectators: {spectators.map((s) => `@${s.username}`).join(", ")}
          </p>
        </div>
      )}

      {error && <p className={`mb-2 ${errorClass}`}>{error}</p>}
      <p className="text-xs text-[#7c7c7c]">
        Live sync: WebSocket push with polling fallback.
      </p>
    </main>
  );
}
