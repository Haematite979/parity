"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ParityMark from "./ParityMark";
import { useRoomSync, type SyncSnapshot, type SyncScoreRow } from "./use-room-sync";
import { displayContent } from "./VerdictBadge";

const sideMeta = {
  for: { label: "FOR", accent: "text-sky-300", bar: "bg-sky-500", chip: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  against: { label: "AGAINST", accent: "text-rose-300", bar: "bg-rose-500", chip: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
} as const;

const phaseLabel: Record<string, string> = { opening: "Opening", rebuttal: "Rebuttal", closing: "Closing" };

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-xs text-slate-400">{label}</span>
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-[width] duration-1000 ease-out ${color}`}
          style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right font-mono text-xs text-slate-300">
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
  const meta = sideMeta[side];
  const judgeNotes = rounds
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
      className={`rounded-2xl border p-4 sm:p-5 ${
        isWinner ? "border-teal-500/50 bg-teal-500/5" : "border-slate-800 bg-slate-900/50"
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <div>
          <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${meta.chip}`}>
            {meta.label}
          </span>
          <span className="ml-2 text-sm text-slate-400">@{username}</span>
        </div>
        <div className="text-right">
          <p className="font-mono text-3xl font-bold text-slate-100">{(final.total ?? 0).toFixed(1)}</p>
          <p className="text-[10px] uppercase tracking-wide text-slate-500">
            / 100 {isWinner && <span className="text-teal-400">· winner</span>}
          </p>
        </div>
      </div>
      <div className="space-y-2">
        <Bar label={`Facts`} value={final.facts ?? 0} max={50} color={meta.bar} />
        <Bar label="Structure" value={final.logicStructure ?? 0} max={20} color={meta.bar} />
        <Bar label="Rebuttal" value={final.logicRebuttal ?? 0} max={20} color={meta.bar} />
        <Bar label="Fallacies" value={final.logicFallacies ?? 0} max={10} color={meta.bar} />
      </div>
      {judgeNotes.length > 0 && (
        <div className="mt-4 space-y-1.5 border-t border-slate-800 pt-3">
          {judgeNotes.map((n) => (
            <p key={n.round} className="text-xs leading-relaxed text-slate-400">
              <span className="font-semibold text-slate-300">Round {n.round} judge:</span> {n.notes}
            </p>
          ))}
        </div>
      )}
      <p className="mt-3 text-[11px] text-slate-600">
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
    return <p className="py-16 text-center text-rose-400">{error}</p>;
  }
  if (!snap) {
    return <p className="py-16 text-center text-slate-500">Loading results…</p>;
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
        await navigator.share({ title: "Parity", url });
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
    <div className="space-y-5">
      {/* winner banner */}
      <div className="rounded-2xl border border-teal-500/40 bg-teal-500/5 p-6 text-center">
        <ParityMark
          size={34}
          state={winner ? "verified" : "idle"}
          style={{ color: winner ? "#2dd4bf" : "#94a3b8", margin: "0 auto 10px" }}
        />
        <p className="text-xs uppercase tracking-widest text-teal-300">Final result</p>
        <p className="mt-2 text-3xl font-bold">
          {winner
            ? `${sideMeta[winner as "for" | "against"].label} wins`
            : finalFor && finalAgainst
              ? "Draw"
              : "Tallying…"}
        </p>
        {finalFor && finalAgainst && (
          <p className="mt-1 font-mono text-lg text-slate-300">
            {finalFor.total?.toFixed(1)} – {finalAgainst.total?.toFixed(1)}
          </p>
        )}
        <p className="mt-1 text-sm text-slate-400">{room.topic}</p>
      </div>

      {/* score breakdown */}
      <div className="grid gap-3 sm:grid-cols-2">
        <SideResult
          side="for"
          username={usernameOf("for")}
          final={finalFor ?? { total: null, facts: null, logicStructure: null, logicRebuttal: null, logicFallacies: null, breakdownJson: null } as SyncScoreRow}
          rounds={roundRows.filter((r) => r.side === "for")}
          isWinner={winner === "for"}
        />
        <SideResult
          side="against"
          username={usernameOf("against")}
          final={finalAgainst ?? { total: null, facts: null, logicStructure: null, logicRebuttal: null, logicFallacies: null, breakdownJson: null } as SyncScoreRow}
          rounds={roundRows.filter((r) => r.side === "against")}
          isWinner={winner === "against"}
        />
      </div>

      {/* verdict stats */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <p className="mb-2 text-sm font-semibold text-slate-300">Fact-check summary</p>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full border border-teal-600/50 px-2.5 py-1 text-teal-300">
            {stats.verified} verified
          </span>
          <span className="rounded-full border border-red-500/50 px-2.5 py-1 text-red-300">
            {stats.contradicted} contradicted
          </span>
          <span className="rounded-full border border-amber-500/50 px-2.5 py-1 text-amber-300">
            {stats.misleading} misleading
          </span>
          <span className="rounded-full border border-slate-600 px-2.5 py-1 text-slate-300">
            {stats.unverifiable} unverifiable
          </span>
          <span className="rounded-full border border-dashed border-slate-600 px-2.5 py-1 text-slate-400">
            {stats.unchecked} opinions/predictions
          </span>
        </div>
        {allFallacies.length > 0 && (
          <div className="mt-3 border-t border-slate-800 pt-3">
            <p className="mb-1.5 text-sm font-semibold text-slate-300">
              Fallacies called out ({allFallacies.length})
            </p>
            <ul className="space-y-1">
              {allFallacies.map((f, i) => (
                <li key={i} className="text-xs text-slate-400">
                  <span className={`font-semibold ${f.severity === "major" ? "text-rose-300" : "text-amber-300"}`}>
                    {f.name} ({f.severity}, {sideMeta[f.side as "for" | "against"]?.label})
                  </span>
                  {f.explanation && ` — ${f.explanation}`}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* transcript */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <p className="mb-3 text-sm font-semibold text-slate-300">Full transcript</p>
        <ol className="space-y-3">
          {turns.map((t) => (
            <li key={t.id} className="rounded-xl border border-slate-800 p-3">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                <span className={`font-bold ${t.side === "for" ? "text-sky-300" : "text-rose-300"}`}>
                  {sideMeta[t.side as "for" | "against"].label}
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
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                {t.timedOut ? "No response submitted before the deadline." : displayContent(t.content ?? "")}
              </p>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[11px] text-slate-600">
          {claims.length} claim{claims.length === 1 ? "" : "s"} fact-checked with sources in the live transcript.
        </p>
      </div>

      {/* actions */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          onClick={share}
          className="flex-1 rounded-xl border border-slate-700 px-4 py-3 font-semibold transition hover:border-sky-500 hover:text-sky-300"
        >
          {copied ? "Link copied!" : "Share result"}
        </button>
        {me.role !== "spectator" && (
          <button
            onClick={rematch}
            disabled={rematchBusy}
            className="flex-1 rounded-xl bg-sky-500 px-4 py-3 font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            {rematchBusy ? "Creating…" : "Rematch"}
          </button>
        )}
        <Link
          href="/dashboard"
          className="flex-1 rounded-xl border border-slate-700 px-4 py-3 text-center font-semibold transition hover:border-slate-500"
        >
          Dashboard
        </Link>
      </div>
      {rematchCode && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-4 text-center">
          <p className="text-sm text-slate-300">Rematch lobby is open — same topic, same sides, fresh coin toss.</p>
          <Link
            href={`/room/${rematchCode}`}
            className="mt-2 inline-block rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Go to room {rematchCode}
          </Link>
        </div>
      )}
      {notice && <p className="text-sm text-rose-400">{notice}</p>}
      <p className="text-xs text-slate-600">
        Debated in room {room.code} · you participated as {me.role}.
      </p>
    </div>
  );
}
