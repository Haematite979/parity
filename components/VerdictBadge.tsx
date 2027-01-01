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
  chip: string;
  markColor?: string;
}

// Presentation-only: hide mock-provider claim markers in submitted text.
export function displayContent(text: string): string {
  return text.replace(/\[\[(claim|opinion|prediction):([^\]]+)\]\]/gi, (_m, _k, inner) => inner).replace(/\[\[fallacy:[^\]]*\]\]/gi, "");
}

// verdict -> ParityMark state mapping (semantic colors come from the mark's CSS)
function visualFor(claim: ClaimView): Visual {
  if (claim.status === "checking" || claim.status === "pending") {
    return { mark: "checking", label: "Checking…", chip: "border-[#7c7c7c] text-white bg-[#282828]" };
  }
  if (claim.status === "failed") {
    return { mark: "idle", label: "Check failed", chip: "border-[#282828] text-[#7c7c7c] bg-[#181818]" };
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
    return {
      mark: "idle",
      label,
      chip: "border-dashed border-[#7c7c7c] text-[#b3b3b3] bg-transparent",
    };
  }
  switch (claim.verdict) {
    case "true":
      return { mark: "verified", label: "Verified", chip: "border-teal-600/60 text-teal-300 bg-teal-500/5" };
    case "false":
      return { mark: "contradicted", label: "Contradicted", chip: "border-red-500/50 text-red-300 bg-red-500/5" };
    case "misleading":
      return { mark: "unverified", label: "Misleading", chip: "border-amber-500/50 text-amber-300 bg-amber-500/5" };
    case "unverifiable":
      return { mark: "unverified", label: "Unverifiable", chip: "border-[#7c7c7c] text-[#b3b3b3] bg-transparent" };
    default:
      return { mark: "idle", label: "Pending", chip: "border-[#282828] text-[#7c7c7c]" };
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
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => hasDetail && setOpen((o) => !o)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${v.chip} ${
            hasDetail ? "cursor-pointer hover:brightness-125" : "cursor-default"
          }`}
          aria-expanded={open}
        >
          <ParityMark size={13} state={v.mark} decorative />
          {v.label}
          {claim.challenged && <span className="text-[10px] font-normal opacity-70">(re-checked)</span>}
          {claim.duplicateOf && <span className="text-[10px] font-normal opacity-70">· repeat</span>}
        </button>
        {canChallenge && claim.status === "done" && claim.checkable && !claim.challenged && (
          <button
            onClick={() => onChallenge(claim.id)}
            className="rounded-full border border-[#7c7c7c] px-2.5 py-1 text-[10px] font-bold text-[#b3b3b3] transition-colors hover:border-white hover:text-white"
            title="Request a fresh re-check of this verdict (1 per player per debate)"
          >
            Challenge
          </button>
        )}
      </div>

      {open && hasDetail && (
        <div className="ml-3 rounded-xl bg-[#121212] p-2.5 text-xs text-white">
          {claim.reason && <p className="leading-relaxed">{claim.reason}</p>}
          {claim.sources.length > 0 && (
            <ul className="mt-1.5 space-y-1">
              {claim.sources.map((s, i) => (
                <li key={i}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="text-[#1ed760] hover:underline break-all"
                  >
                    {s.title || s.url}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {claim.relevance != null && (
            <p className="mt-1.5 text-[10px] text-[#7c7c7c]">
              relevance weight {(claim.relevance * 100).toFixed(0)}%
            </p>
          )}
        </div>
      )}
      <p className="ml-3 text-xs text-[#b3b3b3]">“{displayContent(claim.claimText)}”</p>
    </div>
  );
}
