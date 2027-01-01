"use client";

import { useEffect, useMemo, useState } from "react";
import { useRoomSync, type SyncSnapshot } from "./use-room-sync";
import ParityMark from "./ParityMark";
import VerdictBadge, { type ClaimView } from "./VerdictBadge";

const sideCls = {
  for: {
    label: "FOR",
    chip: "bg-sky-500/15 text-sky-300 border-sky-500/40",
    bubble: "border-sky-500/30 bg-sky-500/5",
    bar: "bg-sky-500",
  },
  against: {
    label: "AGAINST",
    chip: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    bubble: "border-rose-500/30 bg-rose-500/5",
    bar: "bg-rose-500",
  },
} as const;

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
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-sm">
        <span className={danger ? "font-bold text-rose-400" : "text-slate-300"}>
          {danger ? "⏰ " : ""}
          {mm}:{ss}
        </span>
        <span className="text-xs text-slate-500">time left this turn</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${danger ? "bg-rose-500" : "bg-emerald-500"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function ScorePills({ snap }: { snap: SyncSnapshot }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      {(["for", "against"] as const).map((side) => {
        const seat = snap.members.find((m) => m.role === side);
        const finalRow = snap.scores.find((s) => s.kind === "final" && s.side === side);
        const value = finalRow?.total ?? snap.liveScores[side];
        const label = finalRow ? "pts" : "facts";
        return (
          <span
            key={side}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${sideCls[side].chip}`}
          >
            {sideCls[side].label}
            {seat && <span className="font-normal opacity-80">@{seat.username}</span>}
            <span
              className="rounded-full bg-slate-950/60 px-1.5 py-0.5 font-mono"
              title={finalRow ? "Final total (facts + logic)" : "Live facts score"}
            >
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
    return <p className="py-16 text-center text-rose-400">{error}</p>;
  }
  if (!snap) {
    return <p className="py-16 text-center text-slate-500">Loading debate…</p>;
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
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded-full border px-3 py-1 text-xs font-bold ${sideCls[(activeMeta?.side ?? "for") as "for" | "against"].chip}`}
        >
          {activeMeta
            ? `Round ${activeMeta.round}/${room.rounds} · ${phaseLabel[activeMeta.phase]} · ${sideCls[activeMeta.side as "for" | "against"].label} to argue`
            : "Debate ended"}
        </span>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            live ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-800 text-slate-400"
          }`}
          title={live ? "Realtime push connected" : "Realtime unavailable — polling fallback"}
        >
          {live ? "● live" : "○ polling"}
        </span>
        {me.role === "spectator" && (
          <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
            spectating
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
        <p className={`text-sm font-semibold ${isMyTurn ? "text-emerald-400" : "text-slate-400"}`}>
          {isMyTurn
            ? `Your turn — ${phaseLabel[activeMeta.phase]} statement`
            : me.role === "spectator"
              ? `Waiting for @${snap.members.find((m) => m.role === activeMeta.side)?.username ?? "?"}…`
              : "Opponent is writing…"}
        </p>
      )}

      {/* transcript */}
      <ol className="space-y-3">
        {turns.map((t) => (
          <li
            key={t.turnNumber}
            className={`rounded-2xl border p-4 ${sideCls[t.side as "for" | "against"].bubble}`}
          >
            <div className="mb-1.5 flex items-center gap-2 text-xs">
              <span className={`font-bold ${t.side === "for" ? "text-sky-300" : "text-rose-300"}`}>
                {sideCls[t.side as "for" | "against"].label}
              </span>
              {t.username && <span className="text-slate-400">@{t.username}</span>}
              <span className="text-slate-500">
                R{t.round} · {phaseLabel[t.phase] ?? t.phase}
              </span>
              {t.timedOut && (
                <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-semibold text-rose-300">
                  timed out
                </span>
              )}
            </div>
            {t.timedOut ? (
              <p className="italic text-slate-500">No response submitted before the deadline.</p>
            ) : (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                {displayContent(t.content ?? "")}
              </p>
            )}
            <div className="mt-2.5 space-y-2">
              {(claimsByTurn.get(t.id) ?? []).map((c) => (
                <VerdictBadge
                  key={c.id}
                  claim={c}
                  canChallenge={canChallenge}
                  onChallenge={challenge}
                />
              ))}
              {t.fallacies.length > 0 && (
                <div className="ml-3 space-y-1">
                  {t.fallacies.map((f, i) => (
                    <p key={i} className="text-xs text-amber-300/90">
                      <span className="font-semibold">
                        Fallacy: {f.name} ({f.severity})
                      </span>
                      {f.explanation && <span className="text-slate-400"> — {f.explanation}</span>}
                    </p>
                  ))}
                </div>
              )}
              {claimsByTurn.get(t.id)?.some((c) => c.status === "checking") && (
                <p className="ml-3 text-[10px] uppercase tracking-wide text-slate-600">
                  verdicts stream in as each claim is checked…
                </p>
              )}
              {(() => {
                const claims = claimsByTurn.get(t.id) ?? [];
                const job = factcheckJobByTurn.get(t.id);
                const anyFailed = claims.some((c) => c.status === "failed");
                if (anyFailed || job?.status === "failed") {
                  return (
                    <div className="ml-3 flex items-center gap-2">
                      <span className="text-[10px] uppercase tracking-wide text-rose-400">
                        fact-check failed
                      </span>
                      {isDebater && (
                        <button
                          onClick={() => retryFactCheck(t.id)}
                          className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 transition hover:border-sky-500 hover:text-sky-300"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  );
                }
                if (claims.length === 0 && !t.timedOut && job?.status === "done") {
                  return (
                    <p className="ml-3 text-[10px] uppercase tracking-wide text-slate-600">
                      no checkable claims detected
                    </p>
                  );
                }
                return null;
              })()}
            </div>
          </li>
        ))}
        {turns.length === 0 && (
          <li className="rounded-2xl border border-slate-800 p-4 text-sm text-slate-500">
            No arguments yet — the coin toss decides who opens.
          </li>
        )}
      </ol>

      {/* finished banner */}
      {room.status === "finished" && (
        <div className="rounded-2xl border border-indigo-500/40 bg-indigo-500/5 p-5 text-center">
          <p className="text-sm uppercase tracking-widest text-indigo-300">Debate complete</p>
          {finalFor && finalAgainst ? (
            <>
              <p className="mt-1 text-xl font-bold">
                {room.winnerSide
                  ? `${sideCls[room.winnerSide as "for" | "against"].label} wins ${(finalFor.total ?? 0).toFixed(1)}–${(finalAgainst.total ?? 0).toFixed(1)}`
                  : `Draw — ${(finalFor.total ?? 0).toFixed(1)}–${(finalAgainst.total ?? 0).toFixed(1)}`}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {sideCls.for.label}: facts {finalFor.facts?.toFixed(1)} · logic{" "}
                {((finalFor.logicStructure ?? 0) + (finalFor.logicRebuttal ?? 0) + (finalFor.logicFallacies ?? 0)).toFixed(1)}
                {"  |  "}
                {sideCls.against.label}: facts {finalAgainst.facts?.toFixed(1)} · logic{" "}
                {((finalAgainst.logicStructure ?? 0) + (finalAgainst.logicRebuttal ?? 0) + (finalAgainst.logicFallacies ?? 0)).toFixed(1)}
              </p>
              <p className="mt-2 text-sm text-slate-500">
                Full results screen with judge notes lands in Stage 5.
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-bold">
                {room.winnerSide
                  ? `Forfeit — ${sideCls[room.winnerSide as "for" | "against"].label} wins`
                  : "Final scores are being tallied…"}
              </p>
              <p className="mt-2 text-sm text-slate-500">
                Waiting for remaining AI jobs before the totals are locked in.
              </p>
            </>
          )}
        </div>
      )}

      {/* composer */}
      {room.status === "active" && me.role !== "spectator" && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, room.charLimit))}
            disabled={!isMyTurn || busy}
            rows={5}
            placeholder={
              isMyTurn
                ? "Make your argument — every checkable claim will be fact-checked…"
                : "Not your turn right now."
            }
            className="w-full resize-none rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm outline-none focus:border-sky-500 disabled:opacity-40"
          />
          <div className="mt-2 flex items-center justify-between">
            <span
              className={`text-xs ${content.length >= room.charLimit ? "text-rose-400" : "text-slate-500"}`}
            >
              {content.length}/{room.charLimit}
            </span>
            <button
              onClick={submit}
              disabled={!isMyTurn || busy || !content.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-6 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
            >
              {busy && <ParityMark size={16} state="checking" tone="monochrome" decorative />}
              {busy ? "Submitting…" : "Submit turn"}
            </button>
          </div>
          {notice && <p className="mt-2 text-sm text-rose-400">{notice}</p>}
        </div>
      )}

      {error && <p className="text-sm text-rose-400">{error}</p>}
    </div>
  );
}
