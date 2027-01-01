import { sqliteTable, text, integer, real, primaryKey, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

// ---------- better-auth core tables ----------

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  username: text("username").notNull().unique(),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

// ---------- app tables (PLAN v3) ----------

export const rooms = sqliteTable("rooms", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  topic: text("topic").notNull(),
  createdBy: text("created_by").notNull(),
  rounds: integer("rounds").notNull().default(3),
  turnSeconds: integer("turn_seconds").notNull().default(120),
  charLimit: integer("char_limit").notNull().default(500),
  status: text("status").notNull().default("lobby"),
  currentTurn: integer("current_turn").notNull().default(0),
  activeSide: text("active_side"),
  starterSide: text("starter_side"),
  winnerSide: text("winner_side"),
  turnDeadlineAt: integer("turn_deadline_at"),
  timeoutStreakJson: text("timeout_streak_json").notNull().default('{"for":0,"against":0}'),
  rev: integer("rev").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const roomMembers = sqliteTable(
  "room_members",
  {
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    role: text("role").notNull(), // 'for' | 'against' | 'spectator'
    ready: integer("ready", { mode: "boolean" }).notNull().default(false),
    joinedAt: integer("joined_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.roomId, t.userId] }),
    uniqueIndex("one_for_seat").on(t.roomId).where(sql`${t.role} = 'for'`),
    uniqueIndex("one_against_seat").on(t.roomId).where(sql`${t.role} = 'against'`),
  ]
);

export const turns = sqliteTable(
  "turns",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    turnNumber: integer("turn_number").notNull(),
    round: integer("round").notNull(),
    phase: text("phase").notNull(), // opening | rebuttal | closing
    side: text("side").notNull(), // for | against
    userId: text("user_id").notNull(),
    content: text("content"), // null when timed out
    timedOut: integer("timed_out", { mode: "boolean" }).notNull().default(false),
    fallaciesJson: text("fallacies_json"), // [{name, explanation, severity, quote}]
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("turns_room_number").on(t.roomId, t.turnNumber)]
);

export const aiJobs = sqliteTable("ai_jobs", {
  id: text("id").primaryKey(),
  roomId: text("room_id")
    .notNull()
    .references(() => rooms.id, { onDelete: "cascade" }),
  turnId: text("turn_id"),
  type: text("type").notNull(), // factcheck | recheck | fallacies | round_judge | final_judge | moderation
  status: text("status").notNull().default("queued"), // queued | running | done | failed
  attempts: integer("attempts").notNull().default(0),
  error: text("error"),
  createdAt: integer("created_at").notNull(),
  startedAt: integer("started_at"),
  finishedAt: integer("finished_at"),
});

export const claims = sqliteTable("claims", {
  id: text("id").primaryKey(),
  turnId: text("turn_id")
    .notNull()
    .references(() => turns.id, { onDelete: "cascade" }),
  roomId: text("room_id")
    .notNull()
    .references(() => rooms.id, { onDelete: "cascade" }),
  claimText: text("claim_text").notNull(),
  checkable: integer("checkable", { mode: "boolean" }).notNull().default(true),
  kind: text("kind"), // fact | statistic | quote | opinion | prediction | other
  verdict: text("verdict"), // true | false | misleading | unverifiable
  reason: text("reason"),
  sourcesJson: text("sources_json").notNull().default("[]"),
  relevance: real("relevance"),
  duplicateOf: text("duplicate_of"),
  status: text("status").notNull().default("pending"), // pending | checking | done | failed
  challenged: integer("challenged", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
});

export const verdictChallenges = sqliteTable(
  "verdict_challenges",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    claimId: text("claim_id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("challenge_once_per_player").on(t.roomId, t.userId)]
);

export const scores = sqliteTable(
  "scores",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    side: text("side").notNull(), // for | against
    kind: text("kind").notNull().default("final"), // round | final
    round: integer("round"),
    facts: real("facts"),
    logicStructure: real("logic_structure"),
    logicRebuttal: real("logic_rebuttal"),
    logicFallacies: real("logic_fallacies"),
    total: real("total"),
    breakdownJson: text("breakdown_json"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("scores_room_side_kind_round").on(t.roomId, t.side, t.kind, t.round)]
);

export const reports = sqliteTable("reports", {
  id: text("id").primaryKey(),
  roomId: text("room_id")
    .notNull()
    .references(() => rooms.id, { onDelete: "cascade" }),
  turnId: text("turn_id"),
  reportedUser: text("reported_user"),
  reporter: text("reporter").notNull(),
  reason: text("reason").notNull(), // harassment | hate | doxxing | spam | other
  details: text("details"),
  status: text("status").notNull().default("open"),
  createdAt: integer("created_at").notNull(),
});

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(), // e.g. "submit:<userId>:<roomId>"
  windowStart: integer("window_start").notNull(),
  count: integer("count").notNull().default(0),
});
