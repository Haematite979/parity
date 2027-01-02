import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { claims, roomMembers, rooms, scores, user } from "@/lib/db/schema";

const DAY_MS = 86_400_000;

export const DAILY_TOPICS = [
  "Social media does more harm than good",
  "Homework should be banned in primary school",
  "AI will create more jobs than it destroys",
  "City centers should be car-free",
  "Remote work is better than office work",
  "School uniforms should be required",
  "Space exploration is worth the cost",
  "Video games are good for children",
  "New cars should all be electric by 2035",
  "The voting age should be lowered to 16",
  "Books are better than their film adaptations",
  "Every adult should get a basic income",
  "Social media platforms should be liable for user posts",
  "Online classes are as good as classroom classes",
  "Fast food should carry warning labels",
  "Cash should be abolished",
  "Student athletes should be paid",
  "Zoos should be closed",
];

/** Pick the debate prompt for the day and four backup ideas. Pure + deterministic. */
export function dailyPromptFor(now = new Date()) {
  const start = Date.UTC(now.getUTCFullYear(), 0, 0);
  const day = Math.floor((now.getTime() - start) / DAY_MS);
  const prompt = DAILY_TOPICS[day % DAILY_TOPICS.length];
  const suggestions: string[] = [];
  for (let i = 1; i < DAILY_TOPICS.length && suggestions.length < 4; i++) {
    const t = DAILY_TOPICS[(day + i * 5) % DAILY_TOPICS.length];
    if (t !== prompt && !suggestions.includes(t)) suggestions.push(t);
  }
  return { prompt, suggestions };
}

export const RANKS = [
  { name: "Novice", xp: 0 },
  { name: "Apprentice", xp: 100 },
  { name: "Debater", xp: 250 },
  { name: "Orator", xp: 500 },
  { name: "Rhetorician", xp: 900 },
  { name: "Champion", xp: 1500 },
];

function formatDay(ts: number) {
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function clip(text: string, max = 96) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

const VERDICT_LABELS: Record<string, string> = {
  true: "verified",
  false: "contradicted",
  misleading: "marked misleading",
  unverifiable: "unverifiable",
};

export type DebateResult = "win" | "loss" | "draw";

export interface DashRoom {
  code: string;
  topic: string;
  status: string;
  rounds: number;
  role: string;
  createdAt: number;
  updatedAt: number;
  day: string;
  winnerSide: string | null;
  myResult: DebateResult | null;
  opponent: string | null;
  myScore: number | null;
  oppScore: number | null;
}

export interface LeaderRow {
  rank: number;
  username: string;
  debates: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  avgScore: number;
  isMe: boolean;
}

export interface ActivityItem {
  id: string;
  kind: "result" | "claim";
  title: string;
  detail: string;
  day: string;
  time: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  current: number;
  target: number;
}

export interface DashboardData {
  total: number;
  created: number;
  live: number;
  finished: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  debatedFinished: number;
  avgScore: number | null;
  bestScore: number | null;
  recentForm: DebateResult[];
  skills: { label: string; value: number; max: number }[];
  claimsChecked: number;
  claimCounts: { verified: number; contradicted: number; misleading: number; unverifiable: number };
  accuracy: number;
  rank: { name: string; xp: number };
  nextRank: { name: string; xp: number } | null;
  xp: number;
  levelProgress: number;
  dayStreak: number;
  achievements: Achievement[];
  leaderboard: LeaderRow[];
  activity: ActivityItem[];
  heatmap: number[];
  heatmapSum: number;
  activeDays: number;
  rooms: DashRoom[];
}

export async function getDashboardData(session: { id: string; username: string }): Promise<DashboardData> {
  const db = getDb();

  const memberships = await db.select().from(roomMembers).where(eq(roomMembers.userId, session.id));
  const roomIds = memberships.map((m) => m.roomId);
  const roomRows = roomIds.length ? await db.select().from(rooms).where(inArray(rooms.id, roomIds)) : [];
  const roomById = new Map(roomRows.map((r) => [r.id, r]));

  const myRoomMembers = roomIds.length
    ? await db.select().from(roomMembers).where(inArray(roomMembers.roomId, roomIds))
    : [];
  const memberUserIds = [...new Set(myRoomMembers.map((m) => m.userId))];
  const memberUsers = memberUserIds.length
    ? await db.select({ id: user.id, username: user.username }).from(user).where(inArray(user.id, memberUserIds))
    : [];
  const usernameById = new Map(memberUsers.map((u) => [u.id, u.username]));

  const myFinalScores = roomIds.length
    ? await db
        .select()
        .from(scores)
        .where(and(inArray(scores.roomId, roomIds), eq(scores.kind, "final")))
    : [];
  const finalByRoomSide = new Map(myFinalScores.map((s) => [`${s.roomId}:${s.side}`, s]));

  const myClaims = roomIds.length
    ? await db.select().from(claims).where(inArray(claims.roomId, roomIds)).orderBy(desc(claims.createdAt)).limit(300)
    : [];

  // ----- my rooms -----
  const myRooms: DashRoom[] = memberships
    .map((m) => {
      const room = roomById.get(m.roomId);
      if (!room) return null;
      const isDebater = m.role === "for" || m.role === "against";
      const oppRole = m.role === "for" ? "against" : m.role === "against" ? "for" : null;
      const oppMember = oppRole ? myRoomMembers.find((x) => x.roomId === room.id && x.role === oppRole) : undefined;
      const mine = finalByRoomSide.get(`${room.id}:${m.role}`);
      const theirs = oppRole ? finalByRoomSide.get(`${room.id}:${oppRole}`) : undefined;
      let myResult: DebateResult | null = null;
      if (room.status === "finished" && isDebater) {
        myResult = room.winnerSide == null ? "draw" : room.winnerSide === m.role ? "win" : "loss";
      }
      return {
        code: room.code,
        topic: room.topic,
        status: room.status,
        rounds: room.rounds,
        role: m.role,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
        day: formatDay(room.createdAt),
        winnerSide: room.winnerSide,
        myResult,
        opponent: oppMember ? usernameById.get(oppMember.userId) ?? null : null,
        myScore: mine?.total ?? null,
        oppScore: theirs?.total ?? null,
      };
    })
    .filter((x): x is DashRoom => !!x)
    .sort((a, b) => b.createdAt - a.createdAt);

  // ----- stats -----
  const total = myRooms.length;
  const live = myRooms.filter((r) => r.status === "lobby" || r.status === "active").length;
  const finished = myRooms.filter((r) => r.status === "finished").length;
  const created = roomRows.filter((r) => r.createdBy === session.id).length;

  const debatedFinished = myRooms.filter((r) => r.myResult !== null);
  const wins = debatedFinished.filter((r) => r.myResult === "win").length;
  const losses = debatedFinished.filter((r) => r.myResult === "loss").length;
  const draws = debatedFinished.filter((r) => r.myResult === "draw").length;
  const winRate = wins + losses > 0 ? Math.round((wins / (wins + losses)) * 100) : 0;

  const scored = debatedFinished.filter((r) => r.myScore != null);
  const avgScore = scored.length
    ? Math.round((scored.reduce((a, r) => a + (r.myScore ?? 0), 0) / scored.length) * 10) / 10
    : null;
  const bestScore = scored.length ? Math.max(...scored.map((r) => r.myScore ?? 0)) : null;

  const recentForm: DebateResult[] = debatedFinished
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 5)
    .map((r) => r.myResult as DebateResult);

  const skillSums = { facts: 0, structure: 0, rebuttal: 0, fallacies: 0 };
  let skillCount = 0;
  for (const room of roomRows) {
    const member = memberships.find((m) => m.roomId === room.id);
    if (!member || (member.role !== "for" && member.role !== "against")) continue;
    const s = finalByRoomSide.get(`${room.id}:${member.role}`);
    if (!s) continue;
    skillCount += 1;
    skillSums.facts += s.facts ?? 0;
    skillSums.structure += s.logicStructure ?? 0;
    skillSums.rebuttal += s.logicRebuttal ?? 0;
    skillSums.fallacies += s.logicFallacies ?? 0;
  }
  const skills = [
    { label: "Facts", value: skillCount ? skillSums.facts / skillCount : 0, max: 50 },
    { label: "Structure", value: skillCount ? skillSums.structure / skillCount : 0, max: 20 },
    { label: "Rebuttal", value: skillCount ? skillSums.rebuttal / skillCount : 0, max: 20 },
    { label: "Fallacies", value: skillCount ? skillSums.fallacies / skillCount : 0, max: 10 },
  ];

  // ----- fact checks -----
  const checkedClaims = myClaims.filter((c) => c.checkable && c.status === "done" && c.verdict);
  const claimCounts = { verified: 0, contradicted: 0, misleading: 0, unverifiable: 0 };
  for (const c of checkedClaims) {
    if (c.verdict === "true") claimCounts.verified += 1;
    else if (c.verdict === "false") claimCounts.contradicted += 1;
    else if (c.verdict === "misleading") claimCounts.misleading += 1;
    else if (c.verdict === "unverifiable") claimCounts.unverifiable += 1;
  }
  const claimsChecked = checkedClaims.length;
  const accuracy = claimsChecked ? Math.round((claimCounts.verified / claimsChecked) * 100) : 0;

  // ----- activity -----
  const activity: ActivityItem[] = [];
  for (const r of debatedFinished) {
    const scoreText =
      r.myScore != null && r.oppScore != null
        ? ` · ${r.myScore.toFixed(1)}–${r.oppScore.toFixed(1)}`
        : "";
    activity.push({
      id: `result-${r.code}`,
      kind: "result",
      title:
        r.myResult === "win"
          ? "You won a debate"
          : r.myResult === "loss"
            ? "You lost a debate"
            : "Debate ended in a draw",
      detail: `${r.topic}${scoreText}`,
      day: formatDay(r.updatedAt),
      time: r.updatedAt,
    });
  }
  for (const c of checkedClaims.slice(0, 8)) {
    const room = roomRows.find((r) => r.id === c.roomId);
    activity.push({
      id: `claim-${c.id}`,
      kind: "claim",
      title: `Claim ${VERDICT_LABELS[c.verdict ?? ""] ?? "checked"}`,
      detail: `${clip(c.claimText)}${room ? ` · ${room.topic}` : ""}`,
      day: formatDay(c.createdAt),
      time: c.createdAt,
    });
  }
  activity.sort((a, b) => b.time - a.time);
  const feed = activity.slice(0, 7);

  // ----- day streak + heatmap (last 12 weeks) -----
  const now = new Date();
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dayCounts = new Map<number, number>();
  for (const r of myRooms) {
    const d = Math.floor(r.createdAt / DAY_MS) * DAY_MS;
    dayCounts.set(d, (dayCounts.get(d) ?? 0) + 1);
  }
  let dayStreak = 0;
  let cursor = dayCounts.has(todayStart) ? todayStart : todayStart - DAY_MS;
  while (dayCounts.has(cursor)) {
    dayStreak += 1;
    cursor -= DAY_MS;
  }
  const heatmap: number[] = [];
  for (let i = 83; i >= 0; i--) heatmap.push(dayCounts.get(todayStart - i * DAY_MS) ?? 0);
  const activeDays = heatmap.filter((n) => n > 0).length;
  const heatmapSum = heatmap.reduce((a, b) => a + b, 0);

  // ----- XP / rank -----
  const xp = debatedFinished.length * 30 + wins * 50 + claimsChecked * 5 + total * 10;
  let rankIdx = 0;
  for (let i = 0; i < RANKS.length; i++) if (xp >= RANKS[i].xp) rankIdx = i;
  const rank = RANKS[rankIdx];
  const nextRank = RANKS[rankIdx + 1] ?? null;
  const levelProgress = nextRank
    ? Math.min(100, Math.round(((xp - rank.xp) / (nextRank.xp - rank.xp)) * 100))
    : 100;

  // ----- achievements -----
  const achievements: Achievement[] = [
    {
      id: "first-room",
      title: "First step",
      description: "Create or join your first debate",
      icon: "spark",
      current: Math.min(total, 1),
      target: 1,
      unlocked: total >= 1,
    },
    {
      id: "first-win",
      title: "First win",
      description: "Win a finished debate",
      icon: "trophy",
      current: Math.min(wins, 1),
      target: 1,
      unlocked: wins >= 1,
    },
    {
      id: "hat-trick",
      title: "Hat trick",
      description: "Win 3 debates",
      icon: "flame",
      current: Math.min(wins, 3),
      target: 3,
      unlocked: wins >= 3,
    },
    {
      id: "ten-debates",
      title: "Seasoned",
      description: "Take part in 10 debates",
      icon: "users",
      current: Math.min(total, 10),
      target: 10,
      unlocked: total >= 10,
    },
    {
      id: "sharp",
      title: "Sharp mind",
      description: "Score 80 or more in a debate",
      icon: "target",
      current: Math.min(Math.floor(bestScore ?? 0), 80),
      target: 80,
      unlocked: (bestScore ?? 0) >= 80,
    },
    {
      id: "fact-finder",
      title: "Fact finder",
      description: "Get 10 claims fact-checked",
      icon: "book",
      current: Math.min(claimsChecked, 10),
      target: 10,
      unlocked: claimsChecked >= 10,
    },
    {
      id: "accurate",
      title: "Clean record",
      description: "Keep 70% of checked claims verified (5+ checks)",
      icon: "shield",
      current: claimsChecked >= 5 ? Math.min(accuracy, 70) : claimsChecked,
      target: 70,
      unlocked: claimsChecked >= 5 && accuracy >= 70,
    },
    {
      id: "streak",
      title: "On a roll",
      description: "Debate 3 days in a row",
      icon: "bolt",
      current: Math.min(dayStreak, 3),
      target: 3,
      unlocked: dayStreak >= 3,
    },
  ];

  // ----- leaderboard (recent finished debates) -----
  const finishedRoomRows = await db
    .select({ id: rooms.id, winnerSide: rooms.winnerSide })
    .from(rooms)
    .where(eq(rooms.status, "finished"))
    .orderBy(desc(rooms.createdAt))
    .limit(100);
  const finishedIds = finishedRoomRows.map((r) => r.id);
  const fMembers = finishedIds.length
    ? await db.select().from(roomMembers).where(inArray(roomMembers.roomId, finishedIds))
    : [];
  const fScores = finishedIds.length
    ? await db
        .select()
        .from(scores)
        .where(and(inArray(scores.roomId, finishedIds), eq(scores.kind, "final")))
    : [];
  const fUserIds = [
    ...new Set(fMembers.filter((m) => m.role === "for" || m.role === "against").map((m) => m.userId)),
  ];
  const fUsers = fUserIds.length
    ? await db.select({ id: user.id, username: user.username }).from(user).where(inArray(user.id, fUserIds))
    : [];
  const fUsername = new Map(fUsers.map((u) => [u.id, u.username]));
  const fRoomsById = new Map(finishedRoomRows.map((r) => [r.id, r]));
  const fScoreByKey = new Map<string, number>();
  for (const s of fScores) fScoreByKey.set(`${s.roomId}:${s.side}`, s.total ?? 0);

  const lbMap = new Map<
    string,
    { username: string; debates: number; wins: number; draws: number; losses: number; scoreSum: number; scoreCount: number }
  >();
  for (const m of fMembers) {
    if (m.role !== "for" && m.role !== "against") continue;
    const room = fRoomsById.get(m.roomId);
    const uname = fUsername.get(m.userId);
    if (!room || !uname) continue;
    let row = lbMap.get(m.userId);
    if (!row) {
      row = { username: uname, debates: 0, wins: 0, draws: 0, losses: 0, scoreSum: 0, scoreCount: 0 };
      lbMap.set(m.userId, row);
    }
    row.debates += 1;
    if (room.winnerSide == null) row.draws += 1;
    else if (room.winnerSide === m.role) row.wins += 1;
    else row.losses += 1;
    const sc = fScoreByKey.get(`${m.roomId}:${m.role}`);
    if (sc != null) {
      row.scoreSum += sc;
      row.scoreCount += 1;
    }
  }
  const sortedLb = [...lbMap.values()].sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    const aAvg = a.scoreCount ? a.scoreSum / a.scoreCount : 0;
    const bAvg = b.scoreCount ? b.scoreSum / b.scoreCount : 0;
    if (bAvg !== aAvg) return bAvg - aAvg;
    return b.debates - a.debates;
  });
  const allLb: LeaderRow[] = sortedLb.map((r, idx) => ({
    rank: idx + 1,
    username: r.username,
    debates: r.debates,
    wins: r.wins,
    draws: r.draws,
    losses: r.losses,
    winRate: r.wins + r.losses > 0 ? Math.round((r.wins / (r.wins + r.losses)) * 100) : 0,
    avgScore: r.scoreCount ? Math.round((r.scoreSum / r.scoreCount) * 10) / 10 : 0,
    isMe: r.username === session.username,
  }));
  const topLb = allLb.slice(0, 6);
  const myLb = allLb.find((r) => r.isMe);
  const leaderboard = myLb && myLb.rank > 6 ? [...topLb, myLb] : topLb;

  return {
    total,
    created,
    live,
    finished,
    wins,
    losses,
    draws,
    winRate,
    debatedFinished: debatedFinished.length,
    avgScore,
    bestScore,
    recentForm,
    skills,
    claimsChecked,
    claimCounts,
    accuracy,
    rank: { name: rank.name, xp: rank.xp },
    nextRank: nextRank ? { name: nextRank.name, xp: nextRank.xp } : null,
    xp,
    levelProgress,
    dayStreak,
    achievements,
    leaderboard,
    activity: feed,
    heatmap,
    heatmapSum,
    activeDays,
    rooms: myRooms,
  };
}
