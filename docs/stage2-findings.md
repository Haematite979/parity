# Stage 2 complete — live turns, timers, realtime

Tests: `stage2-test.mjs` → **20/20** under `wrangler dev` (full workerd fidelity);
`stage1-test.mjs` regression → **29/29** on the same server. Browser-verified with
agent-browser: login → live room → WS "● live" badge → turn pushed from the API
flipped the UI to "Your turn" with no reload.

## Delivered
- **Turn submission** (`POST /api/rooms/[code]/turns`): server-authoritative — side
  check (403), phase from the derived turn plan, char limit (400), deadline check
  (expired → enforcement runs, late submit rejected), moderation pre-check (422 +
  `ai_jobs` audit row), unique-turn guard, then insert + advance + deadline reset
  + rev bump + DO notify (with new alarm time).
- **Server-controlled timeouts**: RoomDO `alarm()` runs `enforceTurnTimeout`
  (shared D1 compare-and-set module, `lib/debate.ts`): records a timed-out turn,
  advances, and after 2 consecutive timeouts forfeits to the other side. The sync
  endpoint piggybacks the same enforcement, so any open client self-heals the room
  even after a lost alarm. Dev-only `POST /api/dev/expire` (guarded by DEV_TOOLS)
  backdates the deadline and pokes the alarm for testing.
- **Realtime client** (`use-room-sync.ts`): WS push via RoomDO with automatic
  polling fallback, reconnect with latest snapshot, heartbeat keepalive.
- **Debate screen** (`DebateRoom.tsx`): round/phase/side chip, live badge, timer
  bar (turns red under 15s), score pills, side-colored transcript with timed-out
  markers, composer with char counter for the active side, finished/forfeit banner.
- **Rate limit**: 1 successful submission per 2s per player per room — anchored to
  *successful* submits only (rejected attempts don't eat the cooldown).

## Bugs found & fixed (don't regress)
1. **`snapRef` never assigned** in use-room-sync → WS reconnect bailed on stale
   state; badge stuck at "polling". One-line fix, worth re-testing after UI changes.
2. **Rate limiter consumed the cooldown on rejected attempts** → cascading 429s.
   Cooldown now anchors to successful submits only.
3. **OpenNext normalizes `request.url`** inside the Worker — client-facing origin
   must come from Origin/Host headers (`originFromRequest`).
4. **better-auth prefers `process.env.BETTER_AUTH_URL` over the config option** —
   a stale .env.local value was inlined into the built Worker. .env.local must NOT
   set BETTER_AUTH_URL; production pins it as a wrangler secret instead.
5. rounds=2 has no rebuttal phase by design (1-2 opening, 3-4 closing) — tests must
   use rounds=3 to exercise rebuttal.

## Test results
- Turn flow incl. moderation/char-limit/side checks, rate limit, deadline expiry,
  forfeit after 2 strikes, normal completion, spectator transcript: 20/20.
- WS push reaches both clients in wrangler dev; browser push verified visually.
