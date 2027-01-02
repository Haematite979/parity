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
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-control)] px-4 text-[14px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
        aria-expanded={open}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M2 11V1M2 1h7l-1.5 2.5L9 6H2" stroke="currentColor" strokeWidth="1.2" />
        </svg>
        Report
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-72 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3">
          {done ? (
            <p className="flex items-center gap-2 p-2 text-sm text-[var(--text-primary)]">
              <ParityMark size={14} state="verified" decorative /> Report received. Thank you.
            </p>
          ) : (
            <>
              <p className="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Report {turnId ? "this turn" : "this debate"}
              </p>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-label="Report reason"
                className="w-full rounded-md border border-[var(--border-control)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-primary)]"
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
                aria-label="Report details"
                className="mt-2 w-full resize-none rounded-md border border-[var(--border-control)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)]"
              />
              {error && <p className="mt-1.5 text-xs text-[var(--text-primary)] underline decoration-2 underline-offset-2">{error}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  onClick={() => setOpen(false)}
                  className="h-9 rounded-md px-3 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  onClick={submit}
                  disabled={!reason || busy}
                  className="h-9 rounded-md bg-[var(--ink-strong)] px-4 text-[13px] font-medium text-[var(--ink-on-strong)] hover:opacity-90 disabled:opacity-40"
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
