# Stage 1 complete — auth + rooms

Test: `node scripts/stage1-test.mjs` → **29/29 checks** (run twice + once after final
type fixes). Browser-verified with agent-browser: signup → dashboard → create room →
lobby → ready toggle. Production gate: `opennextjs-cloudflare build` ✓.

## Delivered
- **Schema** (drizzle, `drizzle/0000_stage1.sql` applied to local D1): better-auth
  tables + rooms, room_members (partial unique indexes = one player per side),
  turns, ai_jobs, claims, verdict_challenges, scores, reports, rate_limits.
- **Auth**: better-auth email+password on D1; `username` as additional field with
  format + availability enforced in a `databaseHooks.user.create.before` hook
  (DB unique index is the race guard); rate limits: global 100/min, credential
  paths 10/10s via `customRules` (this better-auth version hardcodes special
  rules at 3/10s and only honors `customRules` overrides).
- **Rooms API**: create (6-char code, retry on collision), join (seat claim with
  409 on taken seats, spectator anytime), ready toggle → coin toss → debate start
  (compare-and-set `WHERE status='lobby'` guards double-start; loser reports
  authoritative state), sync snapshot by `rev` with short-circuit, my-rooms list.
- **UI**: landing, signup, login, dashboard (create/join/list), room lobby
  (share code, seat cards, ready, coin-toss reveal). Dark theme, mobile-first.
- **RoomDO**: handles `/do/notify` with optional `alarmAt` (sets the turn alarm)
  — wired from route handlers via `notifyRoom()`.

## Bugs found & fixed (don't regress)
1. **Ready toggle didn't bump `rev`** → other clients never re-synced. Rule:
   *every* mutation bumps `rooms.rev` + notifyRoom.
2. drizzle `innerJoin` + schema-mapping → `orderSelectedFields` infinite recursion
   in Next dev. Removed `{ schema }` from drizzle() and all joins: flat selects +
   JS merges (data is tiny). Keep this pattern.
3. Unlayered `body` rule in globals.css beat Tailwind layered utilities (white
   page). Fixed globals.css; body styles live in `@layer base` now.
4. better-auth requires an `Origin` header on POSTs — test scripts send one.
5. better-auth `unique: true` on additionalFields is NOT enforced; hook required.
6. `next build` prerender: session-dependent pages need `export const dynamic =
   "force-dynamic"` (/, /dashboard, /room/[code]).
7. This better-auth version: hooks are `before`/`after` (not `pre`); rate-limit
   overrides go through `customRules`.

## Known limitations (by design at this stage)
- DO calls fail under `next dev` (platform proxy can't evaluate the wrapper's
  class) — notifyRoom is best-effort + polling covers it. WS + alarms are
  exercised under `wrangler dev` (proven in Stage 0) and in production.
- Lobby shows a "Stage 2" placeholder where the live debate room will be.
