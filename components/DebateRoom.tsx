"use client";

import { useEffect, useMemo, useState } from "react";
import { useRoomSync, type SyncSnapshot } from "./use-room-sync";
import ParityMark from "./ParityMark";
import VerdictBadge, { type ClaimView } from "./VerdictBadge";

const sideLabel: Record<string, string> = { for: "FOR", against: "AGAINST" };

const phaseLabel: Record<string, string> = {
  opening: "Opening",
  rebuttal: "Rebuttal",
  closing: "Closing",
};

// Presentation-only: hide the mock-provider claim markers in submitted text
// (a real provider never sees these; content itself is never rewritten).
function displayContent(text: string): string {
  return text.replace(/\[\[(claim|opinion|prediction):([^\]]+)\]\]/gi, (_m, _k, inner) => inner).replace(/\[\[fallacy:[^\]]*\]\]/gi, "");
}

function initials(name: string | null | undefined): string {
  const clean = (name ?? "").replace(/[^a-zA-Z0-9]/g, "");
  return (clean.slice(0, 2) || "??").toUpperCase();
}

function initialsBadge(active: boolean): string {
  return active
    ? "inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-[var(--ink-strong)] bg-[var(--ink-strong)] font-mono text-[11px] font-medium text-[var(--ink-on-strong)]"
    : "inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-control)] font-mono text-[11px] font-medium text-[var(--text-secondary)]";
}

function TimerBar({ deadline, totalSeconds }: { deadline: number; totalSeconds: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const remainingMs = Math.max(0, deadline - now);
  const remaining = Math.ceil(remainingMs / 1000);
  const pct = Math.max(0, Math.min(100, (remainingMs / (totalSeconds * 1000)) * 100));
  const danger = remaining <= 15;
  const mm = Math.floor(remaining / 60);
  const ss = String(remaining % 60).padStart(2, "0");

  return (
    <div className="space-y-1.5" role="timer" aria-live="off">
      <div className="flex items-center justify-between">
        <span
          className={`font-mono text-[13px] font-medium tabular-nums text-[var(--text-primary)] ${
            danger ? "underline decoration-2 underline-offset-2" : ""
          }`}
        >
          {mm}:{ss}
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
          {danger ? "Time low — this turn" : "Time left this turn"}
        </span>
      </div>
      <div className="h-1 w-full overflow-hidden bg-[var(--bg-hover)]">
        <div
          className={`h-full transition-[width] duration-500 ${
            danger ? "bg-[var(--text-secondary)]" : "bg-[var(--ink-strong)]"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function ScorePills({ snap }: { snap: SyncSnapshot }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {(["for", "against"] as const).map((side) => {
        const seat = snap.members.find((m) => m.role === side);
        const finalRow = snap.scores.find((s) => s.kind === "final" && s.side === side);
        const value = finalRow?.total ?? snap.liveScores[side];
        const label = finalRow ? "pts" : "facts";
        const active = snap.room.activeSide === side && snap.room.status === "active";
        return (
          <span
            key={side}
            className="status-pill"
            data-state={active ? "verified" : "idle"}
            title={finalRow ? "Final total (facts + logic)" : "Live facts score"}
          >
            {sideLabel[side]}
            {seat && <span className="normal-case tracking-normal opacity-75">@{seat.username}</span>}
            <span className="tabular-nums">
              {value.toFixed(1)} {label}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export default function DebateRoom({ code }: { code: string }) {
  const { snap, error, live, refresh } = useRoomSync(code);
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const claimsByTurn = useMemo(() => {
    const map = new Map<string, ClaimView[]>();
    for (const c of snap?.claims ?? []) {
      const list = map.get(c.turnId) ?? [];
      list.push(c);
      map.set(c.turnId, list);
    }
    return map;
  }, [snap]);

  const factcheckJobByTurn = useMemo(() => {
    const map = new Map<string, SyncSnapshot["jobs"][number]>();
    for (const j of snap?.jobs ?? []) {
      if (j.type === "factcheck" && j.turnId) map.set(j.turnId, j);
    }
    return map;
  }, [snap]);

  const finalFor = snap?.scores.find((s) => s.kind === "final" && s.side === "for") ?? null;
  const finalAgainst = snap?.scores.find((s) => s.kind === "final" && s.side === "against") ?? null;

  const activeMeta = useMemo(() => {
    if (!snap) return null;
    const total = snap.room.rounds * 2;
    const t = snap.room.currentTurn;
    if (snap.room.status !== "active" || t < 1 || t > total) return null;
    const round = Math.ceil(t / 2);
    let phase = "rebuttal";
    if (round === 1) phase = "opening";
    else if (round === snap.room.rounds && snap.room.rounds > 1) phase = "closing";
    return { total, round, phase, side: snap.room.activeSide };
  }, [snap]);

  if (error && !snap) {
    return <p className="py-16 text-center text-[var(--text-primary)] underline decoration-2 underline-offset-2">{error}</p>;
  }
  if (!snap) {
    return (
      <div className="space-y-4 py-10" aria-busy="true">
        <div className="h-5 w-48 bg-[var(--bg-hover)]" />
        <div className="h-24 w-full bg-[var(--bg-raised)]" />
        <div className="h-24 w-full bg-[var(--bg-raised)]" />
        <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
          Loading debate…
        </p>
      </div>
    );
  }

  const { room, me, turns } = snap;
  const isMyTurn =
    room.status === "active" && !!room.activeSide && me.role === room.activeSide;

  async function submit() {
    if (!content.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/rooms/${code}/turns`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; reason?: string };
      if (!res.ok) {
        setNotice(data.error ?? `Submit failed (${res.status})`);
        return;
      }
      setContent("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const isDebater = me.role === "for" || me.role === "against";
  const canChallenge = isDebater && (snap?.me.challengesLeft ?? 0) > 0;

  async function challenge(claimId: string) {
    setNotice(null);
    const res = await fetch(`/api/claims/${claimId}/challenge`, { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setNotice(data.error ?? `Challenge failed (${res.status})`);
      return;
    }
    await refresh();
  }

  async function retryFactCheck(turnId: string) {
    setNotice(null);
    const res = await fetch("/api/factcheck/retry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ turnId }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setNotice(data.error ?? `Retry failed (${res.status})`);
      return;
    }
    await refresh();
  }

  return (
    <div className="space-y-6">
      {/* header */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="status-pill" data-state="idle">
          {activeMeta
            ? `Round ${activeMeta.round}/${room.rounds} · ${phaseLabel[activeMeta.phase]} · ${sideLabel[activeMeta.side as "for" | "against"]} to argue`
            : "Debate ended"}
        </span>
        <span
          className="status-pill"
          data-state={live ? "verified" : "unverified"}
          title={live ? "Realtime push connected" : "Realtime unavailable — polling fallback"}
        >
          {live ? "Synced" : "Reconnecting…"}
        </span>
        {me.role === "spectator" && (
          <span className="status-pill" data-state="idle">
            Spectating
          </span>
        )}
      </div>

      <ScorePills snap={snap} />

      {/* timer */}
      {room.status === "active" && room.turnDeadlineAt && (
        <TimerBar deadline={room.turnDeadlineAt} totalSeconds={room.turnSeconds} />
      )}

      {/* turn prompt */}
      {room.status === "active" && activeMeta && (
        <p
          className={`text-sm ${
            isMyTurn
              ? "font-semibold text-[var(--text-primary)]"
              : "text-[var(--text-secondary)]"
          }`}
        >
          {isMyTurn
            ? `Your turn — ${phaseLabel[activeMeta.phase]} statement`
            : me.role === "spectator"
              ? `Waiting for @${snap.members.find((m) => m.role === activeMeta.side)?.username ?? "?"}…`
              : "Opponent is writing…"}
        </p>
      )}

      {/* transcript */}
      <ol className="space-y-0">
        {turns.map((t) => {
          const side = t.side as "for" | "against";
          const claims = claimsByTurn.get(t.id) ?? [];
          const job = factcheckJobByTurn.get(t.id);
          const anyFailed = claims.some((c) => c.status === "failed");
          const active = room.status === "active" && room.activeSide === t.side && isMyTurn;
          return (
            <li key={t.turnNumber} className="border-b border-[var(--border-hairline)] py-6 first:pt-0">
              <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={initialsBadge(active)} aria-hidden="true">
                  {initials(t.username)}
                </span>
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-primary)]">
                  {sideLabel[side]}
                </span>
                {t.username && (
                  <span className="text-[13px] text-[var(--text-secondary)]">@{t.username}</span>
                )}
                <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Turn {String(t.turnNumber).padStart(2, "0")} · R{t.round} ·{" "}
                  {phaseLabel[t.phase] ?? t.phase}
                </span>
                {t.timedOut && (
                  <span className="status-pill" data-state="unverified">
                    Timed out
                  </span>
                )}
              </div>

              {t.timedOut ? (
                <p className="max-w-[65ch] text-[15px] italic leading-[1.6] text-[var(--text-secondary)]">
                  No response submitted before the deadline.
                </p>
              ) : (
                <p className="max-w-[65ch] whitespace-pre-wrap text-[15px] leading-[1.6] text-[var(--text-primary)]">
                  {displayContent(t.content ?? "")}
                </p>
              )}

              <div className="mt-3 space-y-2">
                {claims.map((c) => (
                  <VerdictBadge
                    key={c.id}
                    claim={c}
                    canChallenge={canChallenge}
                    onChallenge={challenge}
                  />
                ))}
                {t.fallacies.length > 0 && (
                  <div className="space-y-2">
                    {t.fallacies.map((f, i) => (
                      <div
                        key={i}
                        className={`max-w-[65ch] pl-3 ${
                          f.severity === "major"
                            ? "border-l-2 border-[var(--text-primary)]"
                            : "border-l border-[var(--border-control)]"
                        }`}
                      >
                        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-primary)]">
                          Logic flag · {f.name} ({f.severity})
                        </p>
                        {f.explanation && (
                          <p className="mt-0.5 text-[13px] leading-[1.5] text-[var(--text-secondary)]">
                            {f.explanation}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {claims.some((c) => c.status === "checking") && (
                  <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Checking primary sources…
                  </p>
                )}
                {(anyFailed || job?.status === "failed") && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="status-pill" data-state="unverified">
                      Check timed out
                    </span>
                    {isDebater && (
                      <button
                        onClick={() => retryFactCheck(t.id)}
                        className="h-6 rounded-md border border-[var(--border-control)] px-2 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        Retry check
                      </button>
                    )}
                  </div>
                )}
                {claims.length === 0 && !t.timedOut && job?.status === "done" && !anyFailed && (
                  <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    No checkable claims detected
                  </p>
                )}
              </div>
            </li>
          );
        })}
        {turns.length === 0 && (
          <li className="flex flex-col items-center gap-2 py-12 text-center">
            <ParityMark size={24} state="idle" decorative />
            <p className="text-[15px] text-[var(--text-secondary)]">
              Turns appear here as speakers submit.
            </p>
            <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
              The coin toss decides who opens.
            </p>
          </li>
        )}
      </ol>

      {/* finished banner */}
      {room.status === "finished" && (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-5 text-center">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
            Debate complete
          </p>
          {finalFor && finalAgainst ? (
            <>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-[-0.02em]">
                {room.winnerSide
                  ? `${sideLabel[room.winnerSide as "for" | "against"]} wins ${(finalFor.total ?? 0).toFixed(1)}–${(finalAgainst.total ?? 0).toFixed(1)}`
                  : `Draw — ${(finalFor.total ?? 0).toFixed(1)}–${(finalAgainst.total ?? 0).toFixed(1)}`}
              </p>
              <p className="mt-2 font-mono text-[12px] text-[var(--text-secondary)]">
                FOR: facts {finalFor.facts?.toFixed(1)} · logic{" "}
                {((finalFor.logicStructure ?? 0) + (finalFor.logicRebuttal ?? 0) + (finalFor.logicFallacies ?? 0)).toFixed(1)}
                {"  |  "}
                AGAINST: facts {finalAgainst.facts?.toFixed(1)} · logic{" "}
                {((finalAgainst.logicStructure ?? 0) + (finalAgainst.logicRebuttal ?? 0) + (finalAgainst.logicFallacies ?? 0)).toFixed(1)}
              </p>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Open the room again to see the full results and transcript.
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 font-medium">
                {room.winnerSide
                  ? `Forfeit — ${sideLabel[room.winnerSide as "for" | "against"]} wins`
                  : "Final scores are being tallied…"}
              </p>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Waiting for remaining AI jobs before the totals are locked in.
              </p>
            </>
          )}
        </div>
      )}

      {/* composer */}
      {room.status === "active" && me.role !== "spectator" && (
        <div className="sticky bottom-0 z-10 -mx-4 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 sm:-mx-6 sm:px-6">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, room.charLimit))}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void submit();
              }
            }}
            disabled={!isMyTurn || busy}
            rows={3}
            aria-label="Your argument"
            placeholder={
              isMyTurn
                ? "Make your argument — every checkable claim will be fact-checked…"
                : "Not your turn right now."
            }
            className="block min-h-11 max-h-[200px] w-full resize-none rounded-md border border-[var(--border-control)] bg-[var(--bg-raised)] px-3 py-2.5 text-[15px] leading-[1.6] text-[var(--text-primary)] outline-none transition-colors duration-150 placeholder:text-[var(--text-muted)] hover:border-[var(--text-primary)] focus:border-[var(--text-primary)] disabled:opacity-40"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span
              className={`font-mono text-[12px] tabular-nums ${
                content.length >= room.charLimit
                  ? "font-semibold text-[var(--text-primary)] underline decoration-2 underline-offset-2"
                  : "text-[var(--text-muted)]"
              }`}
            >
              {content.length}/{room.charLimit}
            </span>
            <button
              onClick={submit}
              disabled={!isMyTurn || busy || !content.trim()}
              className="inline-flex h-11 items-center gap-2 rounded-md bg-[var(--ink-strong)] px-5 text-[14px] font-medium text-[var(--ink-on-strong)] transition-colors duration-150 enabled:hover:opacity-90 enabled:active:opacity-80 disabled:cursor-not-allowed disabled:opacity-30"
              title="Submit turn (Ctrl/⌘ + Enter)"
            >
              {busy && <ParityMark size={16} state="checking" decorative />}
              {busy ? "Submitting…" : "Submit Turn"}
            </button>
          </div>
          {notice && <p className="mt-2 text-sm text-[var(--text-primary)] underline decoration-2 underline-offset-2">{notice}</p>}
        </div>
      )}

      {error && <p className="text-sm text-[var(--text-primary)] underline decoration-2 underline-offset-2">{error}</p>}
    </div>
  );
}
