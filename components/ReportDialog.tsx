"use client";

import { useState } from "react";
import ParityMark from "./ParityMark";

const REASONS = [
  { value: "harassment", label: "Harassment or abuse" },
  { value: "hate", label: "Hate speech" },
  { value: "doxxing", label: "Personal information (doxxing)" },
  { value: "spam", label: "Spam or disruption" },
  { value: "other", label: "Something else" },
];

export default function ReportDialog({ code, turnId }: { code: string; turnId?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, turnId, reason, details }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Report failed (${res.status})`);
        return;
      }
      setDone(true);
      setTimeout(() => setOpen(false), 1200);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="relative inline-block">
      <button
        onClick={() => setOpen((o) => !o)}
        title="Report this debate"
        className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-rose-500 hover:text-rose-300"
        aria-expanded={open}
      >
        ⚑ Report
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-72 rounded-2xl border border-slate-700 bg-slate-900 p-3 shadow-xl">
          {done ? (
            <p className="flex items-center gap-2 p-2 text-sm text-emerald-400">
              <ParityMark size={14} state="verified" decorative /> Report received. Thank you.
            </p>
          ) : (
            <>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                Report {turnId ? "this turn" : "this debate"}
              </p>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm outline-none focus:border-rose-500"
              >
                <option value="">Select a reason…</option>
                {REASONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value.slice(0, 1000))}
                rows={2}
                placeholder="Optional details"
                className="mt-2 w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm outline-none focus:border-rose-500"
              />
              {error && <p className="mt-1.5 text-xs text-rose-400">{error}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  onClick={submit}
                  disabled={!reason || busy}
                  className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-rose-400 disabled:opacity-40"
                >
                  {busy ? "Sending…" : "Submit report"}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </span>
  );
}
