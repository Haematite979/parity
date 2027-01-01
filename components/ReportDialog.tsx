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
        className="inline-flex h-10 shrink-0 items-center rounded-full border border-[#7c7c7c] px-4 text-xs font-bold text-[#b3b3b3] transition-colors duration-100 hover:border-white hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        aria-expanded={open}
      >
        ⚑ Report
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-72 rounded-2xl bg-[#282828] p-3 shadow-xl">
          {done ? (
            <p className="flex items-center gap-2 p-2 text-sm text-[#1ed760]">
              <ParityMark size={14} state="verified" decorative /> Report received. Thank you.
            </p>
          ) : (
            <>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-[#b3b3b3]">
                Report {turnId ? "this turn" : "this debate"}
              </p>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-[4px] bg-[#121212] px-3 py-2 text-sm text-white shadow-[inset_0_0_0_1px_#7c7c7c] outline-none focus:shadow-[inset_0_0_0_2px_#ffffff]"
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
                className="mt-2 w-full resize-none rounded-[4px] bg-[#121212] px-3 py-2 text-sm text-white shadow-[inset_0_0_0_1px_#7c7c7c] outline-none placeholder:text-[#b3b3b3] focus:shadow-[inset_0_0_0_2px_#ffffff]"
              />
              {error && <p className="mt-1.5 text-xs text-[#f15e6c]">{error}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  onClick={() => setOpen(false)}
                  className="rounded-full px-3 py-1.5 text-xs font-bold text-[#b3b3b3] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={submit}
                  disabled={!reason || busy}
                  className="rounded-full bg-rose-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-rose-400 disabled:opacity-40"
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
