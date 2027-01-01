# Deploying Parity to Cloudflare

## 1. Prerequisites

- A Cloudflare account (free tier works)
- Node 20+, npm
- An OpenAI-compatible LLM endpoint (key + base URL + model) and a search API
  key (Tavily, Brave or Serper) for live fact-checking

## 2. Create the database

```bash
cd app
npx wrangler login
wrangler d1 create parity
```

Copy the printed `database_id` into `wrangler.jsonc` (replace the placeholder
`00000000-0000-0000-0000-000000000000`), then apply migrations:

```bash
npx wrangler d1 migrations apply parity --remote
```

## 3. Configure secrets

```bash
wrangler secret put BETTER_AUTH_SECRET      # long random hex
wrangler secret put BETTER_AUTH_URL         # https://your-workers-domain.workers.dev (or custom domain)
wrangler secret put LLM_API_KEY             # OpenAI-compatible API key
wrangler secret put LLM_API_BASE            # https://api.openai.com/v1 (or your endpoint)
wrangler secret put LLM_MODEL               # e.g. gpt-4o-mini
wrangler secret put SEARCH_API_KEY          # Tavily/Brave/Serper key
```

Set the non-secret provider vars in `wrangler.jsonc` → `"vars"`:
`LLM_PROVIDER=openai-compatible`, `SEARCH_PROVIDER=tavily` (or brave/serper),
`LLM_MODEL` if you prefer config over secrets.

## 4. Deploy

```bash
npm run deploy:cf           # opennextjs-cloudflare build + wrangler deploy
```

The Durable Object migration (`v1`, RoomDO) is declared in `wrangler.jsonc` and
applies automatically on first deploy.

## 5. Verify

1. Open the deployed URL → sign up → create a room.
2. Second browser: join by code, both Ready → coin toss.
3. Play one round; confirm verdict badges stream in and scores appear.
4. Finish a debate → results screen with totals and rematch.
5. `wrangler tail` to watch for AI job failures.

## Notes

- **BETTER_AUTH_URL must match the public origin** — better-auth validates the
  Origin header against it (CSRF).
- AI jobs run via `waitUntil` (up to ~30 s after the response). A 3-minute
  watchdog fails stuck jobs; the UI offers Retry.
- All writes go through the Worker; D1 is never client-exposed. Rate limits:
  1 turn submit / 2 s, 3 AI retries / room / 10 min, 5 reports / user / hour,
  10 rooms / user / hour, 1 challenge per player per debate.
- Free-tier sizing: Workers 100k req/day, D1 5M reads/day — polling fallback
  adds ~1 read per client per 3 s in a room; WebSocket push is primary.
