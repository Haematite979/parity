# Stage 4 complete — AI judge and deterministic scoring

Tests: `stage4-test.mjs` → **14/14**; regressions stage1 29/29, stage2 20/20,
stage3 24/24 (all under `wrangler dev`, mock provider). Real-model prompt smoke
(`scripts/prompt-smoke.mjs`, sandbox z-ai SDK standing in for OpenAI) — 8/8:
extraction, evidence-based verdicts with cited sources, bounded independent
judge scores with notes; an embedded prompt-injection attempt had no effect.

## Delivered
- **Facts score (/50) in code** (`lib/scoring.ts`): base 50; false −8×relevance,
  misleading −4×, unverifiable −1×, true +1×; duplicates and relevance<0.2 score
  nothing; clamp 0–50, round to 0.5. The judge never does math.
- **Per-round judge** (`processRoundJudge`): structure /20 + rebuttal /20 per
  side per round with notes; prompt sees only "for"/"against" labels and is
  instructed to score argument quality, not agreement. Rows in `scores`
  (kind=round), idempotent per round.
- **Per-turn fallacy detection** (`processTurnFallacies`): name + plain-language
  explanation + severity stored on `turns.fallacies_json`; fallacy score = base
  10 − (minor 2 / major 4), floor 0.
- **Final aggregation is pure code** (`finalizeDebate`): facts + averaged judge
  sub-scores + fallacy score → totals; winner by total, exact tie = draw;
  forfeit winners preserved. Piggybacked on sync once the debate is finished
  AND no queued/running AI jobs — runs exactly once.
- **UI**: score pills show live facts during play and totals when final;
  finished banner with totals + facts/logic split; fallacies rendered under
  their turns.
- **Provider hardening for OpenAI endpoints**: markdown-fence stripping +
  prose-tolerant JSON extraction; `finish_reason: "length"` detection with
  token-cap escalation on retry (judge 2000→3000, extraction 900→2200);
  schema validation remains the strict gate. `.env.example` documents the
  OpenAI-compatible configuration.

## Bugs found & fixed (don't regress)
1. **Real models wrap JSON in markdown fences** — strict JSON.parse rejected
   every first response. `stripJsonFences()` + schema validation = tolerant
   input, strict gate. This is why the smoke test exists.
2. **Truncated judge output** (finish_reason=length) silently produced broken
   JSON; now detected and retried with an escalated token cap; judge notes
   capped at 40 words in the prompt.
3. `parseFallacies` expected a `{fallacies:[]}` wrapper while the pipeline
   stores a bare array — handle both shapes.
4. Mock `buildSearchQuery` truncated to 6 words, losing verdict markers →
   everything unverifiable. The mock now searches the full claim text.
5. Node script patched a file into syntax garbage ("sed on TS is dangerous") —
   use Edit/Read tools for structural code changes.
6. `git push URL | tail` masks the failure exit code in `||` fallbacks — run
   the push directly.

## Provider configuration (user has OpenAI keys + endpoint)
Local: `.dev.vars` ← `LLM_PROVIDER=openai-compatible`, `LLM_API_BASE`
(https://api.openai.com/v1 or their custom endpoint), `LLM_API_KEY`,
`LLM_MODEL`, `SEARCH_PROVIDER=tavily|brave|serper`, `SEARCH_API_KEY`.
Production: same values as wrangler secrets (see `.env.example`).
