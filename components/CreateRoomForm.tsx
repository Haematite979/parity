"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const inputCls =
  "w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 outline-none focus:border-sky-500";

export default function CreateRoomForm() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [side, setSide] = useState<"for" | "against">("for");
  const [rounds, setRounds] = useState(3);
  const [turnSeconds, setTurnSeconds] = useState(120);
  const [charLimit, setCharLimit] = useState(500);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topic, side, rounds, turnSeconds, charLimit }),
      });
      const data = (await res.json()) as { code?: string; error?: string };
      if (!res.ok || !data.code) {
        setError(data.error ?? `Create failed (${res.status})`);
        return;
      }
      router.push(`/room/${data.code}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <input
        required
        minLength={3}
        maxLength={200}
        placeholder="Debate topic — e.g. “Social media does more harm than good”"
        value={topic}
        onChange={(e) => setTopic(e.target.value)}
        className={inputCls}
      />
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setSide("for")}
          className={`rounded-xl border px-3 py-2.5 font-semibold transition ${
            side === "for"
              ? "border-sky-500 bg-sky-500/10 text-sky-300"
              : "border-slate-700 text-slate-400 hover:border-slate-500"
          }`}
        >
          I argue FOR
        </button>
        <button
          type="button"
          onClick={() => setSide("against")}
          className={`rounded-xl border px-3 py-2.5 font-semibold transition ${
            side === "against"
              ? "border-rose-500 bg-rose-500/10 text-rose-300"
              : "border-slate-700 text-slate-400 hover:border-slate-500"
          }`}
        >
          I argue AGAINST
        </button>
      </div>
      <div className="grid grid-cols-3 gap-3 text-sm">
        <label className="space-y-1">
          <span className="text-slate-400">Rounds</span>
          <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))} className={inputCls}>
            {[1, 2, 3, 4, 5].map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-400">Time / turn</span>
          <select value={turnSeconds} onChange={(e) => setTurnSeconds(Number(e.target.value))} className={inputCls}>
            {[30, 60, 120, 180, 300].map((s) => (
              <option key={s} value={s}>
                {s}s
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-400">Char limit</span>
          <select value={charLimit} onChange={(e) => setCharLimit(Number(e.target.value))} className={inputCls}>
            {[200, 500, 1000, 2000].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && <p className="text-sm text-rose-400">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-xl bg-sky-500 px-4 py-3 font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50 sm:w-auto sm:px-8"
      >
        {busy ? "Creating…" : "Create room"}
      </button>
    </form>
  );
}
