"use client";

import { useState } from "react";
import ParityMark, { type ParityState } from "./ParityMark";

export interface ClaimView {
  id: string;
  turnId: string;
  claimText: string;
  checkable: boolean;
  kind: string | null;
  verdict: string | null;
  reason: string | null;
  sources: { title: string; url: string }[];
  relevance: number | null;
  duplicateOf: string | null;
  status: string;
  challenged: boolean;
}

interface Visual {
  mark: ParityState;
  label: string;
  /** data-state value for the monochrome .status-pill styles */
  pill: "idle" | "checking" | "verified" | "unverified" | "contradicted";
}

// Presentation-only: hide mock-provider claim markers in submitted text.
export function displayContent(text: string): string {
  return text.replace(/\[\[(claim|opinion|prediction):([^\]]+)\]\]/gi, (_m, _k, inner) => inner).replace(/\[\[fallacy:[^\]]*\]\]/gi, "");
}

// Status encoding is shape-driven (see .status-pill in globals.css), not color.
function visualFor(claim: ClaimView): Visual {
  if (claim.status === "checking" || claim.status === "pending") {
    return { mark: "checking", label: "Checking…", pill: "checking" };
  }
  if (claim.status === "failed") {
    return { mark: "idle", label: "Check timed out", pill: "unverified" };
  }
  if (!claim.checkable) {
    const label =
      claim.kind === "opinion"
        ? "Opinion"
        : claim.kind === "prediction"
          ? "Prediction"
          : claim.kind === "quote"
            ? "Quote"
            : "Not checkable";
    return { mark: "idle", label, pill: "unverified" };
  }
  switch (claim.verdict) {
    case "true":
      return { mark: "verified", label: "Verified", pill: "verified" };
    case "false":
      return { mark: "contradicted", label: "Contradicted", pill: "contradicted" };
    case "misleading":
      return { mark: "unverified", label: "Misleading", pill: "unverified" };
    case "unverifiable":
      return { mark: "unverified", label: "Needs context", pill: "unverified" };
    default:
      return { mark: "idle", label: "Pending", pill: "idle" };
  }
}

export default function VerdictBadge({
  claim,
  canChallenge,
  onChallenge,
}: {
  claim: ClaimView;
  canChallenge: boolean;
  onChallenge: (claimId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const v = visualFor(claim);
  const hasDetail = !!claim.reason || claim.sources.length > 0 || claim.challenged;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => hasDetail && setOpen((o) => !o)}
          className={`status-pill min-h-6 transition-colors duration-150 ${
            hasDetail ? "cursor-pointer hover:bg-[var(--bg-hover)]" : "cursor-default"
          }`}
          data-state={v.pill}
          aria-expanded={open}
          disabled={!hasDetail}
          title={hasDetail ? (open ? "Hide claim details" : "Show claim details") : undefined}
        >
          <ParityMark size={13} state={v.mark} decorative />
          {v.label}
          {claim.challenged && <span className="normal-case opacity-70">(re-checked)</span>}
          {claim.duplicateOf && <span className="normal-case opacity-70">· repeat</span>}
        </button>
        {canChallenge && claim.status === "done" && claim.checkable && !claim.challenged && (
          <button
            onClick={() => onChallenge(claim.id)}
            className="h-6 rounded-md border border-[var(--border-control)] px-2 text-[11px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
            title="Request a fresh re-check of this verdict (1 per player per debate)"
          >
            Challenge
          </button>
        )}
      </div>

      {open && hasDetail && (
        <div className="max-w-[65ch] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3 text-[13px] text-[var(--text-primary)]">
          {claim.reason && <p className="leading-relaxed">{claim.reason}</p>}
          {claim.sources.length > 0 && (
            <ul className="mt-2 space-y-1">
              {claim.sources.map((s, i) => (
                <li key={i}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="break-all text-[var(--text-primary)] underline decoration-1 underline-offset-2 hover:decoration-2"
                  >
                    {s.title || s.url}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {claim.relevance != null && (
            <p className="mt-2 font-mono text-[11px] text-[var(--text-muted)]">
              Relevance weight {(claim.relevance * 100).toFixed(0)}%
            </p>
          )}
        </div>
      )}
      <p className="max-w-[65ch] border-l border-[var(--border-hairline)] pl-2 text-[13.5px] leading-[1.55] text-[var(--text-secondary)]">
        “{displayContent(claim.claimText)}”
      </p>
    </div>
  );
}
