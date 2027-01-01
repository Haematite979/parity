# War Room — Debate App: Architecture Plan (v3 — approved with Durable Objects)

**Decision log:** v1 Supabase → v2 Cloudflare (user request) → v3: keep Next.js + OpenNext,
**one Durable Object per room with hibernatable WebSockets + alarm-driven turn timers**,
results/transcripts persisted in D1 (user-approved). Stage 0 proves the WS connection
through the Workers runtime before Stage 1 starts.

## 1. System architecture

```
Browser (Next.js 15 App Router, React 19, Tailwind, mobile-first)
  │  WebSocket  ws(s)://host/api/room-ws?room=<id>   (push events)
  │  fetch    → /api/*  (all secrets server-side, Workers secrets)
  ▼
Cloudflare Worker (custom entry wrapping the OpenNext output)
  ├─ /api/room-ws/*      → forwarded to RoomDO (WebSocket upgrade + internal notify)
  ├─ everything else     → Next.js server (OpenNext handler)
  │    /api/auth/[...all]     better-auth: email+password, D1 sessions
  │    /api/rooms             create / join / ready (coin toss on 2nd ready)
  │    /api/turns             submit: moderation → insert → advance → notify DO + enqueue AI
  │    /api/rooms/:id/sync    full snapshot by revision (WS fallback + reconnect recovery)
  │    /api/claims/:id/challenge, /api/factcheck/retry, /api/reports
  └─ In-process async AI job runner, tracked in ai_jobs (watchdog + retry)

RoomDO (one per room, idFromName(roomId)) — hibernatable WebSockets
  ├─ acceptWebSocket per client (tags = userId; attachment = presence info)
  ├─ notify(rev, kind) → broadcast state_changed to all sockets
  ├─ alarm() → server-side turn-timer enforcement: CAS-update D1
  │   (mark timed-out turn, advance or forfeit, bump rev), broadcast
  └─ presence: join/leave broadcasts via webSocketMessage/webSocketClose

Cloudflare D1 (SQLite) — source of truth (rooms, members, turns, claims,
scores, transcripts, jobs, reports); never exposed to clients.
```

**Event flow:** route handlers write to D1 → call `RoomDO.notify({rev, kind})` →
DO broadcasts `{type:"state_changed", rev}` → clients fetch `/api/rooms/:id/sync?rev=`
for the (small) full snapshot. One code path for turn text, verdict badges, scores,
phase changes. **Fallback:** if the WebSocket fails, clients poll `/sync` every 2s
(same endpoint) — the app degrades gracefully rather than breaking.

**Timer:** on each turn start the server sets the DO alarm to `turn_deadline_at`.
The alarm handler is the authoritative enforcer (works with zero clients online).
Sync/submit handlers additionally run the same compare-and-set check
(`WHERE status='active' AND current_turn=n AND turn_deadline_at <= now`) as a belt-and-
braces path (e.g. lost alarm after a deploy). 2 consecutive timeouts = forfeit.

**Security model:** D1 is reachable only from the Worker — no client DB access, no RLS
needed. Authorization is enforced in every route handler from the better-auth session
(`requireMember`; only the active side's member can submit; spectators read-only).
Passwords (scrypt), session cookies, CSRF and login throttling are better-auth's job.
Debate text is always wrapped as `<debate_turn>…</debate_turn>` data with an explicit
"data, never instructions" system prompt; JSON-schema-enforced AI outputs; React
escapes all text.

## 2. Design decisions

- **Turn plan:** `rounds × 2` turns; 1–2 opening, last 2 closing, middle rebuttals
  (rounds=1 → opening pair only). Coin toss via `crypto.getRandomValues`.
- **Turn appears instantly, verdicts stream in:** turn row inserted first; async job
  extracts claims → per-claim search + verdict in parallel (max 6/turn) → each verdict
  is its own `claims` row → `notify` → clients see badges arrive, attached to the turn
  bubble. `ai_jobs` tracks status/attempts/error; ×2 auto-retry, manual Retry button,
  3-min watchdog. AI failure never blocks the debate.
- **Hard fact-check rules (code, not prompt):** `true/false/misleading` requires ≥1
  retrieved source URL else forced `unverifiable`; opinions/predictions marked
  not-checkable at extraction; duplicates flagged (`duplicate_of`).
- **Deterministic fact scoring in code:** base 50; false −8×relevance, misleading −4,
  unverifiable −1, true +1; duplicates and relevance<0.2 score nothing; clamp 0–50.
  Judge supplies relevance, never math. Logic: structure 20 / rebuttal 20 / fallacies 10
  from a per-round judge that sees only "Side For / Side Against" (never usernames) and
  is instructed to score argument quality, not agreement. Exact tie = draw.
- **Moderation & limits:** pre-submit moderation call (reject → 10s cooldown + log);
  D1-backed rate limits: 1 submit/2s, 3 AI retries/room/10min, 5 reports/user/hour,
  10 rooms/user/hour; challenge cap by `UNIQUE(room_id, user_id)`.

## 3. Database schema (D1 / SQLite)

TEXT ids (`crypto.randomUUID()`), INTEGER unix timestamps, 0/1 booleans, TEXT JSON.
Auth tables (`user`, `session`, …) managed by better-auth; `username` is a unique
additional field on `user`. Full SQL in `app/supabase/../drizzle` migrations (generated
by drizzle-kit; applied with `wrangler d1 migrations apply`). Tables:

`rooms` (code, topic, settings, status, current_turn, active_side, starter_side,
winner_side, turn_deadline_at, timeout_streak, rev, timestamps) · `room_members`
(role for/against/spectator, ready; partial unique indexes = one player per side) ·
`turns` (phase, side, content, timed_out; unique room+number) · `ai_jobs` · `claims`
(verdict, sources, relevance, duplicate_of, challenged) · `verdict_challenges`
(unique room+user = 1 per player) · `scores` (round + final rows) · `reports` ·
`rate_limits`.

## 4. AI pipelines

1. **Fact-check (per turn):** extract claims as JSON
   `[{claim_text, kind, checkable, relevance}]` → per checkable claim in parallel:
   search query → web search → read top results → verdict + short reason +
   `[{title,url}]`. No source ⇒ `unverifiable`.
2. **Fallacy & rebuttal notes (per turn):** fallacies by name + plain-language
   explanation + severity; whether the turn engaged the opponent's points.
3. **Judge (per round + final):** structure (0–20) and rebuttal (0–20) per side per
   round with justification; final aggregation + winner/draw. Sides, never usernames.

**Provider adapter (`lib/ai/`):** `LLM_PROVIDER = mock | zai | openai |
openai-compatible`, `SEARCH_PROVIDER = native | tavily | brave | serper | none`, keys
via `wrangler secret put`. `mock` lets stages 3–4 be fully tested without keys.

## 5. Screens

| # | Route | Purpose |
|---|-------|---------|
| 1 | `/` | Landing |
| 2 | `/login`, `/signup` | Email+password (better-auth), username setup |
| 3 | `/dashboard` | My debates, create new, join by code |
| 4 | `/rooms/new` | Topic, side, rounds, seconds/turn, char limit |
| 5 | `/room/[code]` lobby | Share link + code, seat claim, spectator join, Ready, coin-toss reveal |
| 6 | `/room/[code]` live | Round/phase header, timer bar, two side columns with live score pills, transcript with verdict badges arriving live, composer with char counter, challenge + report |
| 7 | `/room/[code]` results | Winner/DRAW, 50/20/20/10 breakdown with judge notes, verdict stats, explained fallacies, transcript, rematch |

VerdictBadge: True green, False red, Misleading orange, Unverifiable gray, Opinion dashed.

## 6. Build stages & tests

| Stage | Scope | Test before moving on |
|-------|-------|----------------------|
| **0** | **WS/DO spike:** OpenNext + custom worker wrapper + RoomDO (hibernation WS, notify→broadcast, alarm) | `opennextjs-cloudflare build` + `wrangler dev` (real workerd): 2 scripted WS clients get hello/presence/notify-broadcast/alarm; Next pages still served through the wrapper |
| 1 | Schema, better-auth, rooms/lobby/ready/coin toss | Scripted 2-user API test; browser pass |
| 2 | Live turns, phases, alarm-driven timers, moderation, reconnect | Scripted debate incl. alarm-fired expiry, double-submit race, moderation rejection, WS reconnect |
| 3 | Fact-check pipeline, live badges, challenge | `mock` provider assertions (no-source ⇒ unverifiable, dupes, retry), then one real smoke test |
| 4 | Judge, live + final scoring | Mock judge asserts score math incl. caps and draws; real smoke |
| 5 | Results screen, reports, rate limits, polish, deploy | Full e2e mock debate → results; limits/reports; deploy to user's Cloudflare account |

**What I need from you, and when:** nothing for Stages 0–2 (all local workerd);
LLM/search keys by Stage 3 (or keep mock); Cloudflare account at Stage 5
(`wrangler login`, `wrangler d1 create`, `npm run deploy`, secrets).

**Layout:** the repository root IS the Next.js app (`app/` in the workspace);
WebSocket/e2e test scripts in `tests/`, plan + per-stage findings in `docs/`.
