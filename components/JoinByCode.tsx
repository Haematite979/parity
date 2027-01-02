"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  cardClass,
  errorClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";

interface RoomInfo {
  code: string;
  topic: string;
  status: string;
  seats: { for: string | null; against: string | null };
  spectators: string[];
  myRole: string | null;
}

const seatBase =
  "flex h-11 items-center justify-center rounded-md border px-4 font-mono text-[12px] font-medium uppercase tracking-[0.04em] transition-colors duration-150 disabled:cursor-not-allowed";

export default function JoinByCode() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<RoomInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function lookup(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setInfo(null);
    if (code.trim().length !== 6) {
      setError("Room codes are 6 characters");
      return;
    }
    const res = await fetch(`/api/rooms/${code.trim().toUpperCase()}`);
    const data = (await res.json()) as RoomInfo & { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Room not found");
      return;
    }
    if (data.myRole) {
      router.push(`/room/${data.code}`);
      return;
    }
    setInfo(data);
  }

  async function join(role: "for" | "against" | "spectator") {
    if (!info) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: info.code, role }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Join failed");
        return;
      }
      router.push(`/room/${info.code}`);
    } finally {
      setBusy(false);
    }
  }

  const seatCls = (taken: boolean) =>
    `${seatBase} ${
      taken
        ? "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)]"
        : "border-[var(--border-control)] text-[var(--text-primary)] hover:border-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
    }`;

  return (
    <div className={`${cardClass} h-full`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
          Join by code
        </h2>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">6 characters</span>
      </div>
      <form onSubmit={lookup} className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={6}
          placeholder="ABC123"
          aria-label="Room code"
          className={`${inputClass} flex-1 font-mono text-base uppercase tracking-widest`}
        />
        <button type="submit" className={`${secondaryButtonClass} shrink-0`}>
          Find
        </button>
      </form>
      {error && (
        <p role="alert" className={`mt-3 ${errorClass}`}>
          {error}
        </p>
      )}
      {info && (
        <div className="mt-4 space-y-3 border-t border-[var(--border-hairline)] pt-4">
          <p className="text-[15px] text-[var(--text-primary)]">{info.topic}</p>
          {info.status !== "lobby" ? (
            <button
              onClick={() => join("spectator")}
              disabled={busy}
              className={`${primaryButtonClass} w-full`}
            >
              Debate in progress — join as spectator
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => join("for")}
                disabled={busy || !!info.seats.for}
                className={seatCls(!!info.seats.for)}
              >
                {info.seats.for ? `FOR: @${info.seats.for}` : "Argue FOR"}
              </button>
              <button
                onClick={() => join("against")}
                disabled={busy || !!info.seats.against}
                className={seatCls(!!info.seats.against)}
              >
                {info.seats.against ? `AGAINST: @${info.seats.against}` : "Argue AGAINST"}
              </button>
              <button
                onClick={() => join("spectator")}
                disabled={busy}
                className={`${secondaryButtonClass} col-span-2`}
              >
                Spectate ({info.spectators.length})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
