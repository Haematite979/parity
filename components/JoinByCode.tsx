"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface RoomInfo {
  code: string;
  topic: string;
  status: string;
  seats: { for: string | null; against: string | null };
  spectators: string[];
  myRole: string | null;
}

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
    `rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
      taken
        ? "border-slate-800 text-slate-500"
        : "border-sky-500/60 text-sky-300 hover:bg-sky-500/10"
    }`;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-6">
      <h2 className="mb-3 text-lg font-semibold">Join by code</h2>
      <form onSubmit={lookup} className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={6}
          placeholder="ABC123"
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-lg tracking-widest outline-none focus:border-sky-500"
        />
        <button
          type="submit"
          className="rounded-xl border border-slate-600 px-5 font-semibold transition hover:border-sky-500 hover:text-sky-300"
        >
          Find
        </button>
      </form>
      {error && <p className="mt-2 text-sm text-rose-400">{error}</p>}
      {info && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-slate-300">{info.topic}</p>
          {info.status !== "lobby" ? (
            <button
              onClick={() => join("spectator")}
              disabled={busy}
              className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold transition hover:bg-slate-700 disabled:opacity-50"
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
                {info.seats.for ? `FOR: ${info.seats.for}` : "Argue FOR"}
              </button>
              <button
                onClick={() => join("against")}
                disabled={busy || !!info.seats.against}
                className={seatCls(!!info.seats.against)}
              >
                {info.seats.against ? `AGAINST: ${info.seats.against}` : "Argue AGAINST"}
              </button>
              <button
                onClick={() => join("spectator")}
                disabled={busy}
                className="col-span-2 rounded-xl border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:border-slate-500"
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
