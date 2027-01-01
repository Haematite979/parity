# Stage 3 complete — fact-checking pipeline

Tests: `stage3-test.mjs` → **24/24** under `wrangler dev` (LLM_PROVIDER=mock).
Regressions: stage1 29/29, stage2 20/20 on the same server. Browser-verified:
verdict badges stream into the transcript with ParityMark states
(verified ≡ teal / contradicted sheared red / opinion dashed), Challenge buttons,
"● live" push, marker-free display.

## Delivered
- **Provider adapter** (`lib/ai/`): `LLM_PROVIDER = mock | zai | openai |
  openai-compatible` — all fetch-based, workerd-safe. OpenAI-compatible client
  (LLM_API_BASE/KEY/MODEL) + search backends (tavily | brave | serper). Prompt
  builders in pure `prompts.ts` with the anti-injection DATA_GUARD: debate text
  and evidence always wrapped in tags, "data never instructions", verdict
  without a retrieved source is refused by the prompt AND forced in code.
- **Pipeline** (`lib/ai/pipeline.ts`): turn → extract claims (JSON schema
  validated, max 6, opinions/predictions not checkable) → cross-turn duplicate
  linking (`duplicateOf`) → per-claim search + verify in parallel → each verdict
  lands as its own row + rev bump, so badges arrive across syncs. Per-claim
  verify failures degrade gracefully (claim failed, job done); extraction
  failures retry up to 3 attempts then mark the job failed. Watchdog fails
  stuck `running` jobs after 3 min (piggybacked on sync). Hard rule in code:
  true/false/misleading with zero sources → forced unverifiable.
- **Routes**: `POST /api/claims/:id/challenge` (one per player per debate, DB
  unique constraint, debaters only, re-verify single claim fresh),
  `POST /api/factcheck/retry` (3 per room per 10 min, resets failed claims,
  grants fresh attempts). Sync now carries claims, jobs, and
  `me.challengesLeft`.
- **UI** (`VerdictBadge.tsx`): verdict → ParityMark state mapping
  (checking/verified/unverified/contradicted/idle), expandable reason +
  source links (noopener nofollow), repeat-claim tag, re-checked tag,
  Challenge + Retry affordances, mock-marker-stripped display.

## Bugs found & fixed (don't regress)
1. **Job row never created** when `processFactCheck` was called without a
   jobId (rewrite dropped `insertJob`) — the pipeline ran invisibly. Every run
   now owns exactly one row.
2. **`getCloudflareContext()` is dead inside `waitUntil` callbacks**
   (AsyncLocalStorage is request-scoped): any env/DO access in the pipeline
   after the response throws. Fix: `makeRoomNotifier()` captures the DO stub
   while the request is alive; `db` and stubs are passed by closure. Never call
   getEnv() from waitUntil code.
3. A combined `build | grep && nohup wrangler &` command masked a build failure
   and left a stale bundle running ("markers still visible"). Build results
   must be asserted (grep for the completion line) before starting the server.
4. Per-claim verify failure = graceful (claim failed, job done) — UI Retry
   shows when a claim OR job failed; tests assert the same contract.

## Mapping (for Stage 4 scoring)
true→verified, false→contradicted, misleading/unverifiable→unverified,
opinion/prediction→idle-dashed, duplicates score nothing (duplicateOf),
relevance weight from the provider.
