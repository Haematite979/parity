"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  errorClass,
  fieldLabelClass,
  inputClass,
  primaryButtonClass,
} from "@/components/ui";

const sideButtonBase =
  "flex h-12 items-center justify-center rounded-full border px-4 text-sm font-bold transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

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
        className={inputClass}
      />
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setSide("for")}
          aria-pressed={side === "for"}
          className={`${sideButtonBase} ${
            side === "for"
              ? "border-sky-400 bg-sky-500/15 text-sky-300"
              : "border-[#7c7c7c] text-[#b3b3b3] hover:border-white hover:text-white"
          }`}
        >
          I argue FOR
        </button>
        <button
          type="button"
          onClick={() => setSide("against")}
          aria-pressed={side === "against"}
          className={`${sideButtonBase} ${
            side === "against"
              ? "border-rose-400 bg-rose-500/15 text-rose-300"
              : "border-[#7c7c7c] text-[#b3b3b3] hover:border-white hover:text-white"
          }`}
        >
          I argue AGAINST
        </button>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <label className="block">
          <span className={fieldLabelClass}>Rounds</span>
          <select
            value={rounds}
            onChange={(e) => setRounds(Number(e.target.value))}
            className={inputClass}
          >
            {[1, 2, 3, 4, 5].map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={fieldLabelClass}>Time / turn</span>
          <select
            value={turnSeconds}
            onChange={(e) => setTurnSeconds(Number(e.target.value))}
            className={inputClass}
          >
            {[30, 60, 120, 180, 300].map((s) => (
              <option key={s} value={s}>
                {s}s
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={fieldLabelClass}>Char limit</span>
          <select
            value={charLimit}
            onChange={(e) => setCharLimit(Number(e.target.value))}
            className={inputClass}
          >
            {[200, 500, 1000, 2000].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p role="alert" className={errorClass}>
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className={`${primaryButtonClass} w-full sm:w-auto`}
      >
        {busy ? "Creating…" : "Create room"}
      </button>
    </form>
  );
}
