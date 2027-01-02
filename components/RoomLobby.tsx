"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ParityMark from "./ParityMark";
import DebateRoom from "./DebateRoom";
import ResultsScreen from "./ResultsScreen";
import ReportDialog from "./ReportDialog";
import {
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

function RoomFrame({ code, topic, children }: { code: string; topic: string; children: React.ReactNode }) {
  return (
    <main className={pageClass}>
      <header className="mb-6 flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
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

  if (room.status === "finished") {
    return (
      <RoomFrame code={room.code} topic={room.topic}>
        <ResultsScreen code={room.code} />
      </RoomFrame>
    );
  }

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
      <header className="mb-6 border-b border-[var(--border-hairline)] pb-4">
        <p className={eyebrowClass}>Room {room.code}</p>
        <h1 className={`${headingClass} mt-1`}>{room.topic}</h1>
        <p className={`mt-2 font-mono text-[12px] ${mutedClass}`}>
          {room.rounds} round{room.rounds > 1 ? "s" : ""} · {room.turnSeconds}s per turn ·{" "}
          {room.charLimit} char limit
        </p>
      </header>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={room.code}
          aria-label="Room code"
          className="h-11 w-28 rounded-md border border-[var(--border-control)] bg-[var(--bg-canvas)] px-3 text-center font-mono text-base tracking-widest text-[var(--text-primary)]"
        />
        <button
          onClick={() => {
            navigator.clipboard?.writeText(`${location.origin}/room/${room.code}`);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className={secondaryButtonClass}
        >
          {copied ? "Copied!" : "Copy invite"}
        </button>
        <span className="status-pill ml-auto" data-state="idle">
          {started ? room.status : "lobby"}
        </span>
      </div>

      <section className="mb-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-4">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
            For
          </p>
          <p className="mt-1 text-[15px] font-medium text-[var(--text-primary)]">
            {seatFor ? `@${seatFor.username}` : "Open seat"}
          </p>
          {seatFor && (
            <p className="mt-2">
              <span
                className="status-pill"
                data-state={seatFor.ready ? "verified" : "idle"}
              >
                {seatFor.ready ? "Ready" : "Not ready"}
              </span>
            </p>
          )}
          {!seatFor && me.role !== "against" && (
            <button
              onClick={() => claim("for")}
              disabled={busy}
              className={`${secondaryButtonClass} mt-3`}
            >
              Argue FOR
            </button>
          )}
        </div>
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-4">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
            Against
          </p>
          <p className="mt-1 text-[15px] font-medium text-[var(--text-primary)]">
            {seatAgainst ? `@${seatAgainst.username}` : "Open seat"}
          </p>
          {seatAgainst && (
            <p className="mt-2">
              <span
                className="status-pill"
                data-state={seatAgainst.ready ? "verified" : "idle"}
              >
                {seatAgainst.ready ? "Ready" : "Not ready"}
              </span>
            </p>
          )}
          {!seatAgainst && me.role !== "for" && (
            <button
              onClick={() => claim("against")}
              disabled={busy}
              className={`${secondaryButtonClass} mt-3`}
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
          className={`${me.ready ? primaryButtonClass : secondaryButtonClass} mb-6 h-12 w-full text-[15px]`}
        >
          {me.ready && <ParityMark size={16} state="verified" decorative />}
          {me.ready ? "Ready — waiting for opponent…" : "I'm ready"}
        </button>
      )}

      {!started && me.role === "none" && (
        <button onClick={() => claim("spectator")} disabled={busy} className={`${secondaryButtonClass} mb-6 w-full`}>
          Join as spectator
        </button>
      )}

      {spectators.length > 0 && (
        <div className="mb-6 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-4 py-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
            Spectators: {spectators.map((s) => `@${s.username}`).join(", ")}
          </p>
        </div>
      )}

      {error && <p className={`mb-2 ${errorClass}`}>{error}</p>}
      <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
        Live sync: WebSocket push with polling fallback.
      </p>
    </main>
  );
}
