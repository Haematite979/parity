"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ParityMark from "./ParityMark";
import { useRoomSync, type SyncSnapshot, type SyncScoreRow } from "./use-room-sync";
import { displayContent } from "./VerdictBadge";
import { primaryButtonClass, secondaryButtonClass } from "./ui";

const sideLabel: Record<string, string> = { for: "FOR", against: "AGAINST" };

const phaseLabel: Record<string, string> = { opening: "Opening", rebuttal: "Rebuttal", closing: "Closing" };

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-24 shrink-0 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-secondary)]">
        {label}
      </span>
      <div className="h-1.5 flex-1 overflow-hidden bg-[var(--bg-hover)]">
        <div
          className="h-full bg-[var(--ink-strong)] transition-[width] duration-500 ease-out"
          style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right font-mono text-[12px] tabular-nums text-[var(--text-primary)]">
        {value.toFixed(1)}
      </span>
    </div>
  );
}

function SideResult({
  side,
  username,
  final,
  rounds,
  isWinner,
}: {
  side: "for" | "against";
  username: string;
  final: SyncScoreRow;
  rounds: SyncScoreRow[];
  isWinner: boolean;
}) {
  const judgeNotes = rounds
    .slice()
    .sort((a, b) => (a.round ?? 0) - (b.round ?? 0))
    .map((r) => {
      let notes = "";
      try {
        notes = (JSON.parse(r.breakdownJson ?? "{}") as { notes?: string }).notes ?? "";
      } catch {
        /* ignore */
      }
      return { round: r.round, notes };
    })
    .filter((n) => n.notes);

  return (
    <div
      className={`rounded-lg border bg-[var(--bg-raised)] p-4 sm:p-5 ${
        isWinner ? "border-[var(--ink-strong)]" : "border-[var(--border-hairline)]"
      }`}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="status-pill" data-state={isWinner ? "verified" : "idle"}>
            {sideLabel[side]}
          </span>
          <span className="text-[13px] text-[var(--text-secondary)]">@{username}</span>
          {isWinner && (
            <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Winner
            </span>
          )}
        </div>
        <div className="text-right">
          <p className="font-mono text-3xl font-semibold tabular-nums leading-none text-[var(--text-primary)]">
            {(final.total ?? 0).toFixed(1)}
          </p>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
            / 100
          </p>
        </div>
      </div>
      <div className="space-y-2.5">
        <Bar label="Facts" value={final.facts ?? 0} max={50} />
        <Bar label="Structure" value={final.logicStructure ?? 0} max={20} />
        <Bar label="Rebuttal" value={final.logicRebuttal ?? 0} max={20} />
        <Bar label="Fallacies" value={final.logicFallacies ?? 0} max={10} />
      </div>
      {judgeNotes.length > 0 && (
        <div className="mt-4 space-y-1.5 border-t border-[var(--border-hairline)] pt-3">
          {judgeNotes.map((n) => (
            <p key={n.round} className="text-[13px] leading-[1.5] text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">Round {n.round} judge:</span> {n.notes}
            </p>
          ))}
        </div>
      )}
      <p className="mt-3 font-mono text-[11px] leading-[1.4] text-[var(--text-muted)]">
        Facts computed from fact-check verdicts · logic averaged over {rounds.length} judged
        round{rounds.length === 1 ? "" : "s"}
      </p>
    </div>
  );
}

export default function ResultsScreen({ code }: { code: string }) {
  const { snap, error } = useRoomSync(code, 8000);
  const [copied, setCopied] = useState(false);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [rematchCode, setRematchCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stats = useMemo(() => {
    const counts = { verified: 0, contradicted: 0, misleading: 0, unverifiable: 0, unchecked: 0 };
    for (const c of snap?.claims ?? []) {
      if (!c.checkable) counts.unchecked += 1;
      else if (c.verdict === "true") counts.verified += 1;
      else if (c.verdict === "false") counts.contradicted += 1;
      else if (c.verdict === "misleading") counts.misleading += 1;
      else if (c.verdict === "unverifiable") counts.unverifiable += 1;
    }
    return counts;
  }, [snap]);

  const allFallacies = useMemo(
    () => (snap?.turns ?? []).flatMap((t) => t.fallacies.map((f) => ({ ...f, side: t.side }))),
    [snap]
  );

  if (error && !snap) {
    return <p className="py-16 text-center text-[var(--text-primary)] underline decoration-2 underline-offset-2">{error}</p>;
  }
  if (!snap) {
    return (
      <div className="space-y-4 py-10" aria-busy="true">
        <div className="h-28 w-full border border-[var(--border-hairline)] bg-[var(--bg-raised)]" />
        <div className="h-40 w-full border border-[var(--border-hairline)] bg-[var(--bg-raised)]" />
        <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
          Loading results…
        </p>
      </div>
    );
  }

  const { room, members, me, turns, claims } = snap;
  const finalFor = snap.scores.find((s) => s.kind === "final" && s.side === "for") ?? null;
  const finalAgainst = snap.scores.find((s) => s.kind === "final" && s.side === "against") ?? null;
  const roundRows = snap.scores.filter((s) => s.kind === "round");
  const usernameOf = (role: string) =>
    members.find((m) => m.role === role)?.username ?? "unknown";
  const winner = room.winnerSide;

  async function share() {
    const url = `${location.origin}/room/${room.code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "parity", url });
        return;
      } catch {
        /* fall back to clipboard */
      }
    }
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function rematch() {
    setRematchBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/rooms/${room.code}/rematch`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
      if (!res.ok || !data.code) {
        setNotice(data.error ?? `Rematch failed (${res.status})`);
        return;
      }
      setRematchCode(data.code);
    } finally {
      setRematchBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* result header — neutral, no partisan banner */}
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-6 text-center">
        <ParityMark
          size={24}
          state="idle"
          decorative
          style={{ color: "var(--text-secondary)", margin: "0 auto 10px" }}
        />
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
          Final result
        </p>
        <p className="mt-2 text-3xl font-semibold tracking-[-0.03em]">
          {winner
            ? `${sideLabel[winner as "for" | "against"]} wins`
            : finalFor && finalAgainst
              ? "Draw"
              : "Tallying…"}
        </p>
        {finalFor && finalAgainst && (
          <p className="mt-1 font-mono text-lg tabular-nums text-[var(--text-primary)]">
            {finalFor.total?.toFixed(1)} – {finalAgainst.total?.toFixed(1)}
          </p>
        )}
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{room.topic}</p>
      </div>

      {/* score breakdown */}
      <div className="grid gap-3 sm:grid-cols-2">
        <SideResult
          side="for"
          username={usernameOf("for")}
          final={finalFor ?? ({ total: null, facts: null, logicStructure: null, logicRebuttal: null, logicFallacies: null, breakdownJson: null } as SyncScoreRow)}
          rounds={roundRows.filter((r) => r.side === "for")}
          isWinner={winner === "for"}
        />
        <SideResult
          side="against"
          username={usernameOf("against")}
          final={finalAgainst ?? ({ total: null, facts: null, logicStructure: null, logicRebuttal: null, logicFallacies: null, breakdownJson: null } as SyncScoreRow)}
          rounds={roundRows.filter((r) => r.side === "against")}
          isWinner={winner === "against"}
        />
      </div>

      {/* verdict stats */}
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-4 sm:p-5">
        <p className="mb-3 text-sm font-semibold leading-[1.4] tracking-[-0.01em]">
          Fact-check summary
        </p>
        <div className="flex flex-wrap gap-2">
          <span className="status-pill" data-state="verified">
            {stats.verified} Verified
          </span>
          <span className="status-pill" data-state="contradicted">
            {stats.contradicted} Contradicted
          </span>
          <span className="status-pill" data-state="unverified">
            {stats.misleading} Misleading
          </span>
          <span className="status-pill" data-state="unverified">
            {stats.unverifiable} Needs context
          </span>
          <span className="status-pill" data-state="idle">
            {stats.unchecked} Opinions / predictions
          </span>
        </div>
        {allFallacies.length > 0 && (
          <div className="mt-4 border-t border-[var(--border-hairline)] pt-4">
            <p className="mb-2 text-sm font-semibold leading-[1.4] tracking-[-0.01em]">
              Logic flags ({allFallacies.length})
            </p>
            <ul className="space-y-2">
              {allFallacies.map((f, i) => (
                <li
                  key={i}
                  className={`pl-3 ${
                    f.severity === "major"
                      ? "border-l-2 border-[var(--text-primary)]"
                      : "border-l border-[var(--border-control)]"
                  }`}
                >
                  <p className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-primary)]">
                    {f.name} ({f.severity}, {sideLabel[f.side as "for" | "against"]})
                  </p>
                  {f.explanation && (
                    <p className="mt-0.5 text-[13px] leading-[1.5] text-[var(--text-secondary)]">
                      {f.explanation}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* transcript */}
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-4 sm:p-5">
        <p className="mb-2 text-sm font-semibold leading-[1.4] tracking-[-0.01em]">
          Full transcript
        </p>
        <ol>
          {turns.map((t) => (
            <li key={t.id} className="border-b border-[var(--border-hairline)] py-4 last:border-b-0 last:pb-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-primary)]">
                  {sideLabel[t.side as "for" | "against"]}
                </span>
                {t.username && <span className="text-[13px] text-[var(--text-secondary)]">@{t.username}</span>}
                <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Turn {String(t.turnNumber).padStart(2, "0")} · R{t.round} · {phaseLabel[t.phase] ?? t.phase}
                </span>
                {t.timedOut && (
                  <span className="status-pill" data-state="unverified">
                    Timed out
                  </span>
                )}
              </div>
              <p className="max-w-[65ch] whitespace-pre-wrap text-[15px] leading-[1.6] text-[var(--text-primary)]">
                {t.timedOut ? "No response submitted before the deadline." : displayContent(t.content ?? "")}
              </p>
            </li>
          ))}
        </ol>
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
          {claims.length} claim{claims.length === 1 ? "" : "s"} fact-checked with sources in the live transcript.
        </p>
      </div>

      {/* actions */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button onClick={share} className={`${secondaryButtonClass} flex-1`}>
          {copied ? "Link copied!" : "Share result"}
        </button>
        {me.role !== "spectator" && (
          <button onClick={rematch} disabled={rematchBusy} className={`${primaryButtonClass} flex-1`}>
            {rematchBusy ? "Creating…" : "Rematch"}
          </button>
        )}
        <Link href="/dashboard" className={`${secondaryButtonClass} flex-1`}>
          Dashboard
        </Link>
      </div>
      {rematchCode && (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-4 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            Rematch lobby is open — same topic, same sides, fresh coin toss.
          </p>
          <Link href={`/room/${rematchCode}`} className={`${primaryButtonClass} mt-3`}>
            Go to room {rematchCode}
          </Link>
        </div>
      )}
      {notice && <p className="text-sm text-[var(--text-primary)] underline decoration-2 underline-offset-2">{notice}</p>}
      <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
        Debated in room {room.code} · you participated as {me.role}
      </p>
    </div>
  );
}
