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

Optional — social sign-in (Google and Apple buttons hide nothing when unset; a
click shows a short "not set up yet" message):

```bash
wrangler secret put GOOGLE_CLIENT_ID        # OAuth 2.0 Web client ID
wrangler secret put GOOGLE_CLIENT_SECRET
wrangler secret put APPLE_CLIENT_ID         # Sign in with Apple Services ID
wrangler secret put APPLE_CLIENT_SECRET     # Sign in with Apple key JWT (up to 6 months)
wrangler secret put APPLE_APP_BUNDLE_IDENTIFIER   # optional, native apps only
```

Register these authorized redirect URIs with each provider:

- Google: `<BETTER_AUTH_URL>/api/auth/callback/google`
- Apple: `<BETTER_AUTH_URL>/api/auth/callback/apple` (Apple requires HTTPS;
  the Services ID domain must match the site)

A provider is enabled only when its client ID and secret are both set. For
local development, put the same values in `.dev.vars`.

Set the non-secret provider vars in `wrangler.jsonc` → `"vars"`:
`LLM_PROVIDER=openai-compatible`, `SEARCH_PROVIDER=tavily` (or brave/serper),
`LLM_MODEL` if you prefer config over secrets.

## 4. Deploy

```bash
npm run deploy:cf           # opennextjs-cloudflare build + wrangler deploy
```

For Cloudflare Workers Builds (Git push deploys), set these commands in the
trigger settings (dashboard: Worker → Settings → Builds, or the Workers Builds
API):

- Build command: `npm run build:cf`
- Deploy command: `npx opennextjs-cloudflare deploy`
- Preview branches: build `npm run build:cf`, deploy `npx opennextjs-cloudflare upload`

The default build command `npm run build` runs only `next build`. It does not
create `.open-next`, and the deploy step needs it. Wrangler then fails with
"Could not find compiled Open Next config".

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
