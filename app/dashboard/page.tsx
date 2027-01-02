import { redirect } from "next/navigation";
import { getSessionUserFromHeaders } from "@/lib/auth";
import { dailyPromptFor, getDashboardData } from "@/lib/dashboard";
import CreateRoomForm from "@/components/CreateRoomForm";
import JoinByCode from "@/components/JoinByCode";
import RoomList from "@/components/RoomList";
import SignOutButton from "@/components/SignOutButton";
import ParityMark from "@/components/ParityMark";
import DashIcon from "@/components/dashboard/icons";
import {
  cardClass,
  eyebrowClass,
  primaryButtonClass,
  secondaryButtonClass,
  sectionTitleClass,
} from "@/components/ui";

// Session-dependent page: never prerender.
export const dynamic = "force-dynamic";

function StatTile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-4 py-3.5">
      <p className={eyebrowClass}>{label}</p>
      <p className="mt-2 font-mono text-[24px] font-semibold leading-none tabular-nums tracking-[-0.02em] text-[var(--text-primary)]">
        {value}
      </p>
      {hint && (
        <p className="mt-1.5 font-mono text-[11px] text-[var(--text-muted)]">{hint}</p>
      )}
    </div>
  );
}

function PanelHeader({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className={eyebrowClass}>{title}</h2>
      {hint && <span className="font-mono text-[11px] text-[var(--text-muted)]">{hint}</span>}
    </div>
  );
}

function SkillBar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-secondary)]">
          {label}
        </span>
        <span className="font-mono text-[12px] tabular-nums text-[var(--text-primary)]">
          {value > 0 ? value.toFixed(1) : "—"}{" "}
          <span className="text-[var(--text-muted)]">/ {max}</span>
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-hover)]">
        <div
          className="h-full rounded-full bg-[var(--ink-strong)] transition-[width] duration-500 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default async function Dashboard() {
  const session = await getSessionUserFromHeaders();
  if (!session) redirect("/login");

  const data = await getDashboardData(session);
  const prompt = dailyPromptFor();
  const unlockedCount = data.achievements.filter((a) => a.unlocked).length;

  const verdictTiles = [
    { label: "Verified", value: data.claimCounts.verified },
    { label: "Contradicted", value: data.claimCounts.contradicted },
    { label: "Misleading", value: data.claimCounts.misleading },
    { label: "Unverifiable", value: data.claimCounts.unverifiable },
  ];

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      <header className="mb-10 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <ParityMark size={20} decorative />
          <span className="text-[18px] font-semibold leading-none tracking-[-0.03em]">
            parity
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden font-mono text-[12px] text-[var(--text-muted)] sm:inline">
            @{session.username}
          </span>
          <SignOutButton />
        </div>
      </header>

      {/* hero */}
      <section className="mb-6 grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <p className={eyebrowClass}>Dashboard</p>
          <h1 className="mt-2 max-w-[22ch] text-[30px] font-semibold leading-[1.05] tracking-[-0.03em] text-balance sm:text-[38px]">
            Welcome back,{" "}
            <span className="text-[var(--text-secondary)]">@{session.username}</span>
          </h1>
          <p className="mt-3 max-w-[52ch] text-[15px] leading-relaxed text-[var(--text-secondary)]">
            Start a new debate, join one with a code, or pick up a room below. Every claim you
            make is fact-checked, and every round is scored.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <a href="#new-debate" className={primaryButtonClass}>
              Start a debate
            </a>
            <a href="#join-room" className={secondaryButtonClass}>
              Join with code
            </a>
            <a href="#my-debates" className={secondaryButtonClass}>
              My debates
            </a>
          </div>
        </div>
        <div className={`${cardClass} flex flex-col justify-between gap-4 lg:col-span-2`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className={eyebrowClass}>Rank</p>
              <p className="mt-1.5 text-[22px] font-semibold leading-none tracking-[-0.02em]">
                {data.rank.name}
              </p>
              <p className="mt-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                {data.xp} XP
                {data.nextRank
                  ? ` · ${data.nextRank.name} at ${data.nextRank.xp} XP`
                  : " · top rank reached"}
              </p>
            </div>
            <span
              className="status-pill shrink-0"
              data-state={data.dayStreak > 0 ? "verified" : "idle"}
            >
              <DashIcon name="flame" size={12} /> {data.dayStreak} day streak
            </span>
          </div>
          <div>
            <div className="flex items-baseline justify-between font-mono text-[11px] text-[var(--text-muted)]">
              <span>{data.nextRank ? "Level progress" : "Max level"}</span>
              <span>{data.levelProgress}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--bg-hover)]">
              <div
                className="h-full rounded-full bg-[var(--ink-strong)] transition-[width] duration-500 ease-out"
                style={{ width: `${data.levelProgress}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* stats */}
      <section className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Your activity">
        <StatTile label="Debates" value={data.total} hint={`${data.created} created`} />
        <StatTile label="Wins" value={data.wins} hint={`${data.winRate}% win rate`} />
        <StatTile label="Live" value={data.live} hint="lobby or active" />
        <StatTile
          label="Avg score"
          value={data.avgScore != null ? data.avgScore.toFixed(1) : "—"}
          hint={data.bestScore != null ? `best ${data.bestScore.toFixed(1)}` : "no scores yet"}
        />
        <StatTile
          label="Fact checks"
          value={data.claimsChecked}
          hint={`${data.claimCounts.verified} verified`}
        />
        <StatTile label="Active days" value={data.activeDays} hint="last 12 weeks" />
      </section>

      {/* performance + achievements */}
      <div className="grid gap-4 lg:grid-cols-5">
        <section className={`${cardClass} lg:col-span-3`}>
          <PanelHeader title="Performance" hint="final scores as a debater" />
          {data.debatedFinished === 0 ? (
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Finish a debate to unlock your score breakdown, form guide, and win record. Your
              first result starts the count here.
            </p>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <p className={eyebrowClass}>Record</p>
                  <p className="mt-2 font-mono text-[34px] font-semibold leading-none tabular-nums tracking-[-0.02em]">
                    {data.wins}
                    <span className="text-[var(--text-muted)]">–</span>
                    {data.losses}
                    <span className="text-[var(--text-muted)]">–</span>
                    {data.draws}
                  </p>
                  <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    wins · losses · draws · {data.winRate}% win rate
                  </p>
                </div>
                {data.recentForm.length > 0 && (
                  <div>
                    <p className={eyebrowClass}>Recent form</p>
                    <div className="mt-2 flex items-center gap-1.5">
                      {data.recentForm.map((r, i) => (
                        <span
                          key={i}
                          className={`flex h-6 w-6 items-center justify-center rounded-md font-mono text-[11px] font-semibold ${
                            r === "win"
                              ? "bg-[var(--ink-strong)] text-[var(--ink-on-strong)]"
                              : r === "loss"
                                ? "border border-[var(--border-control)] text-[var(--text-secondary)]"
                                : "border border-dashed border-[var(--border-control)] text-[var(--text-muted)]"
                          }`}
                        >
                          {r === "win" ? "W" : r === "loss" ? "L" : "D"}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-md border border-[var(--border-hairline)] px-3 py-2.5">
                    <p className={eyebrowClass}>Avg</p>
                    <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums">
                      {data.avgScore != null ? data.avgScore.toFixed(1) : "—"}
                    </p>
                  </div>
                  <div className="rounded-md border border-[var(--border-hairline)] px-3 py-2.5">
                    <p className={eyebrowClass}>Best</p>
                    <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums">
                      {data.bestScore != null ? data.bestScore.toFixed(1) : "—"}
                    </p>
                  </div>
                </div>
              </div>
              <div className="space-y-3.5">
                <p className={eyebrowClass}>Average skill</p>
                {data.skills.map((s) => (
                  <SkillBar key={s.label} label={s.label} value={s.value} max={s.max} />
                ))}
                <p className="pt-1 font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Facts /50 · Structure /20 · Rebuttal /20 · Fallacies /10
                </p>
              </div>
            </div>
          )}
        </section>

        <section className={`${cardClass} lg:col-span-2`}>
          <PanelHeader title="Achievements" hint={`${unlockedCount} of ${data.achievements.length} unlocked`} />
          <ul className="space-y-2.5">
            {data.achievements.map((a) => (
              <li key={a.id} className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
                    a.unlocked
                      ? "border-[var(--ink-strong)] bg-[var(--ink-strong)] text-[var(--ink-on-strong)]"
                      : "border-[var(--border-hairline)] text-[var(--text-muted)]"
                  }`}
                >
                  <DashIcon name={a.icon} size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p
                      className={`truncate text-[13px] font-medium ${
                        a.unlocked ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {a.title}
                    </p>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                      {a.current}/{a.target}
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">{a.description}</p>
                  {!a.unlocked && (
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-[var(--bg-hover)]">
                      <div
                        className="h-full bg-[var(--text-secondary)]"
                        style={{ width: `${Math.min(100, (a.current / a.target) * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* create + join */}
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <section id="new-debate" className={`${cardClass} lg:col-span-3`}>
          <PanelHeader title="New debate" hint="pick a side, set the rules" />
          <CreateRoomForm dailyPrompt={prompt.prompt} suggestions={prompt.suggestions} />
        </section>
        <div id="join-room" className="lg:col-span-2">
          <JoinByCode />
        </div>
      </div>

      {/* leaderboard + fact checks */}
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <section className={`${cardClass} lg:col-span-2`}>
          <PanelHeader title="Leaderboard" hint="finished debates" />
          {data.leaderboard.length === 0 ? (
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              No finished debates yet. Be the first name on the board.
            </p>
          ) : (
            <ol className="space-y-1">
              {data.leaderboard.map((row) => (
                <li
                  key={row.username}
                  className={`flex items-center gap-3 rounded-md px-2 py-2 ${
                    row.isMe ? "border border-[var(--border-control)]" : ""
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                      row.isMe
                        ? "bg-[var(--ink-strong)] text-[var(--ink-on-strong)]"
                        : "border border-[var(--border-hairline)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {row.rank}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                      @{row.username}
                      {row.isMe && (
                        <span className="ml-1.5 font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                          you
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--text-muted)]">
                      {row.debates} debate{row.debates === 1 ? "" : "s"} · {row.winRate}% win rate
                    </p>
                  </div>
                  <div className="text-right font-mono">
                    <p className="text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
                      {row.wins}W
                    </p>
                    <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                      {row.avgScore ? row.avgScore.toFixed(1) : "—"}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className={`${cardClass} lg:col-span-3`}>
          <PanelHeader title="Fact-check digest" hint="claims in your rooms" />
          <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
            Every checkable claim in your rooms gets a verdict with sources. Accuracy is the share
            of checked claims that came back verified.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {verdictTiles.map((t) => (
              <div
                key={t.label}
                className="rounded-md border border-[var(--border-hairline)] px-3 py-2.5"
              >
                <p className={eyebrowClass}>{t.label}</p>
                <p className="mt-1.5 font-mono text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
                  {t.value}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-4">
            <div className="flex items-baseline justify-between font-mono text-[11px] text-[var(--text-muted)]">
              <span>Verified share</span>
              <span>{data.accuracy}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--bg-hover)]">
              <div
                className="h-full rounded-full bg-[var(--ink-strong)] transition-[width] duration-500 ease-out"
                style={{ width: `${data.accuracy}%` }}
              />
            </div>
          </div>
        </section>
      </div>

      {/* activity + heatmap */}
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <section className={`${cardClass} lg:col-span-3`}>
          <PanelHeader title="Recent activity" hint="results and fact checks" />
          {data.activity.length === 0 ? (
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Your debate history and fact-check verdicts will show up here.
            </p>
          ) : (
            <ul className="space-y-3">
              {data.activity.map((a) => (
                <li key={a.id} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                    <DashIcon name={a.kind === "result" ? "trophy" : "book"} size={14} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[13px] font-medium text-[var(--text-primary)]">{a.title}</p>
                      <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                        {a.day}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[12px] text-[var(--text-secondary)]">
                      {a.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${cardClass} lg:col-span-2`}>
          <PanelHeader title="Activity" hint="last 12 weeks" />
          <div
            className="grid grid-flow-col grid-rows-7 gap-1"
            role="img"
            aria-label={`${data.activeDays} active days in the last 12 weeks`}
          >
            {data.heatmap.map((count, i) => (
              <span
                key={i}
                title={`${count} debate${count === 1 ? "" : "s"}`}
                className="h-3.5 w-3.5 rounded-[2px]"
                style={{
                  backgroundColor:
                    count === 0 ? "var(--bg-hover)" : `rgba(247, 247, 245, ${0.28 + Math.min(count, 3) * 0.24})`,
                }}
              />
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <p className={eyebrowClass}>Active days</p>
              <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums">{data.activeDays}</p>
            </div>
            <div>
              <p className={eyebrowClass}>Debates</p>
              <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums">{data.heatmapSum}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
            <span>Less</span>
            {[0, 1, 2, 3].map((n) => (
              <span
                key={n}
                className="h-2.5 w-2.5 rounded-[2px]"
                style={{
                  backgroundColor:
                    n === 0 ? "var(--bg-hover)" : `rgba(247, 247, 245, ${0.28 + n * 0.22})`,
                }}
              />
            ))}
            <span>More</span>
          </div>
        </section>
      </div>

      {/* my debates */}
      <section id="my-debates" className="mt-10">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className={sectionTitleClass}>My debates</h2>
          <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
            {data.total} room{data.total === 1 ? "" : "s"}
          </span>
        </div>
        <RoomList rooms={data.rooms} />
      </section>
    </main>
  );
}
