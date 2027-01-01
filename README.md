<p align="center">
  <img src="public/parity-logo.svg" alt="Parity" width="72" />
</p>

<h1 align="center">Parity</h1>

<p align="center">
  <strong>Live debate, AI fact-checked.</strong><br>
  Two people argue. Every claim is checked against the web. Logic is scored. Fallacies are named.
</p>

---

<p align="center"><strong>Live:</strong> <a href="https://parity.abayomioluwasina40.workers.dev">https://parity.abayomioluwasina40.workers.dev</a></p>

## What it is

Parity is a real-time, text-based debate arena. Two players pick a topic, argue
For and Against over timed turns, and an AI referee works alongside them:

- **Fact-checking** — checkable claims are extracted from every turn, verified
  against live web search, and labeled **Verified**, **Needs context**, or
  **Contradicted** with a short reason and source links. Opinions and
  predictions are marked as not checkable. No source, no verdict — claims are
  never labeled without retrieved evidence.
- **Logic scoring (100 pts)** — Facts 50 (accuracy weighted by relevance; false
  claims lose points, repeats earn nothing) + Logic 50 (argument structure 20,
  rebuttal quality 20, fallacies 10, each fallacy named and explained). The
  judge sees sides, never usernames, and scores argument quality — not which
  side it agrees with. Draws are allowed.
- **Live infrastructure** — server-controlled turn timers, instant WebSocket
  push, graceful disconnect recovery, and timeout forfeits. All debate state
  lives in the database, so every client self-heals on reconnect.

## How a debate works

1. Create a room: topic, your side, number of rounds, seconds per turn,
   character limit.
2. Share the 6-character room code. Your opponent claims the other seat;
   anyone else can join read-only as a spectator.
3. Both players hit **Ready**. A coin toss decides who opens.
4. Timed turns alternate: opening statements, rebuttals, closings. Verdict
   badges stream into the transcript as fact-checks complete.
5. Final screen: winner, score breakdown, verdict stats, and the full
   annotated transcript.

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>Next.js App Router · Tailwind"] -->|"WebSocket push"| DO
    B -->|"fetch /api/*"| W

    subgraph CF["Cloudflare"]
        W["Worker<br/>custom entry wrapping OpenNext"] --> DO["RoomDO<br/>1 Durable Object per room<br/>hibernating WebSockets + alarms"]
        W --> D1[("D1 SQLite<br/>rooms · turns · claims · scores")]
        DO --> D1
        W --> AI["AI adapter<br/>fact extraction · verdicts · judge"]
    end

    AI --> LLM["LLM + web search<br/>provider pluggable (mock / zai / openai)"]
```

- **Every write** goes through the Worker — the database is never exposed to
  clients. Authorization is enforced per route from the session.
- The **Durable Object** is the room's live hub: it fans out state changes over
  hibernating WebSockets and owns the turn timer via a native alarm — the
  deadline is enforced server-side even if every participant closes their tab.
- Debate text is treated as **data, never instructions**: prompts wrap turns in
  explicit delimiters, outputs are schema-enforced JSON, and verdicts without a
  retrieved source are forced to *needs context*.

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript, Tailwind v4 |
| Hosting / runtime | Cloudflare Workers via `@opennextjs/cloudflare` |
| Realtime | One Durable Object per room, WebSocket hibernation, DO alarms |
| Database | Cloudflare D1 (SQLite) with Drizzle ORM migrations |
| Auth | better-auth (email + password, D1 sessions) |
| AI | Provider-agnostic adapter — configured for OpenAI-compatible endpoints (`mock` / `zai` / `openai` / `openai-compatible`) + Tavily/Brave/Serper web search |

## Getting started

```bash
npm install
npm run dev            # next dev on :3000 (local D1 + DO bindings via platform proxy)
```

Create the local database schema:

```bash
npx wrangler d1 migrations apply parity --local
```

`npm run dev` runs entirely locally — no Cloudflare account needed. The AI adapter
defaults to `LLM_PROVIDER=mock` (deterministic, offline). To run on a real model,
copy `.env.example` to `.dev.vars` and set `LLM_PROVIDER=openai-compatible`,
`LLM_API_BASE`, `LLM_API_KEY`, `LLM_MODEL` plus a search key (`SEARCH_PROVIDER`,
`SEARCH_API_KEY`). Every AI output is schema-validated; verdicts without a
retrieved source are forced to *needs context*.

## Testing

Each build stage ships with a scripted suite that runs against a live server:

```bash
npx opennextjs-cloudflare build
npx wrangler dev --port 8787 &        # full workerd fidelity (DOs, alarms, WebSockets)

node tests/stage1-test.mjs            # auth + rooms + coin toss      (29 checks)
node tests/stage2-test.mjs            # turns, timers, forfeit, WS push (20 checks)
```

## Deploying to Cloudflare

```bash
wrangler login
wrangler d1 create parity
npx wrangler d1 migrations apply parity --remote
wrangler secret put BETTER_AUTH_SECRET
wrangler secret put BETTER_AUTH_URL       # pin your production origin
npm run deploy:cf
```

## Project status

All five stages shipped: realtime debates, AI fact-checking, judge scoring, results.
See [DEPLOY.md](DEPLOY.md) to put it on your own Cloudflare account.

| Stage | Scope | Status |
| --- | --- | --- |
| 0 | WebSocket / Durable Object spike | ✅ shipped |
| 1 | Auth, rooms, lobby, coin toss | ✅ shipped |
| 2 | Live turns, timers, forfeits, realtime UI | ✅ shipped |
| 3 | Fact-checking pipeline, verdict badges, challenges | ✅ shipped |
| 4 | AI judge, live + final scoring | ✅ shipped |
| 5 | Results screen, reports, rematch, rate limits | ✅ shipped |

Design decisions and per-stage findings live in [`docs/`](docs).

## License

[MIT](LICENSE)
