// OpenAI-compatible chat provider + separate web-search backends, all via
// fetch (workerd-safe). Configure with LLM_API_BASE / LLM_API_KEY / LLM_MODEL
// and SEARCH_PROVIDER (tavily | brave | serper) + SEARCH_API_KEY.
import {
  type AIProvider,
  type FallacyItem,
  type JudgeTurnInput,
  type RoundJudgeOutput,
  type Evidence,
  type ExtractedClaim,
  type VerdictResult,
  parseExtraction,
  parseVerdict,
} from "./provider";
import { extractionPrompt, fallaciesPrompt, roundJudgePrompt, searchQueryPrompt, verifyPrompt } from "./prompts";
import { validateFallacies, validateJudgeRoundOutput } from "../scoring";

interface ChatEnv {
  LLM_API_BASE?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
  SEARCH_PROVIDER?: string;
  SEARCH_API_KEY?: string;
}

async function chatJson(
  env: ChatEnv,
  system: string,
  user: string,
  maxTokens = 1200
): Promise<string> {
  const base = (env.LLM_API_BASE ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.LLM_API_KEY ?? ""}`,
    },
    body: JSON.stringify({
      model: env.LLM_MODEL ?? "gpt-4o-mini",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.1,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) {
    throw new Error(`LLM API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string }; finish_reason?: string }[];
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("LLM API: empty completion");
  // Truncated JSON (finish_reason=length) is useless downstream -- surface it
  // so the caller's retry (with an escalated cap) can recover.
  if (data.choices?.[0]?.finish_reason === "length") {
    throw new Error("LLM API: completion truncated (length)");
  }
  return content;
}

async function tavilySearch(env: ChatEnv, query: string): Promise<Evidence[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      api_key: env.SEARCH_API_KEY,
      query,
      max_results: 5,
      search_depth: "basic",
    }),
  });
  if (!res.ok) throw new Error(`Tavily ${res.status}`);
  const data = (await res.json()) as {
    results?: { title?: string; url?: string; content?: string }[];
  };
  return (data.results ?? [])
    .filter((r) => typeof r.url === "string" && r.url.startsWith("http"))
    .map((r) => ({ title: r.title ?? r.url!, url: r.url!, snippet: (r.content ?? "").slice(0, 500) }));
}

async function braveSearch(env: ChatEnv, query: string): Promise<Evidence[]> {
  const res = await fetch(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`,
    { headers: { "x-subscription-token": env.SEARCH_API_KEY ?? "", accept: "application/json" } }
  );
  if (!res.ok) throw new Error(`Brave ${res.status}`);
  const data = (await res.json()) as {
    web?: { results?: { title?: string; url?: string; description?: string }[] };
  };
  return (data.web?.results ?? [])
    .filter((r) => typeof r.url === "string" && r.url.startsWith("http"))
    .map((r) => ({ title: r.title ?? r.url!, url: r.url!, snippet: (r.description ?? "").slice(0, 500) }));
}

async function serperSearch(env: ChatEnv, query: string): Promise<Evidence[]> {
  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": env.SEARCH_API_KEY ?? "" },
    body: JSON.stringify({ q: query, num: 5 }),
  });
  if (!res.ok) throw new Error(`Serper ${res.status}`);
  const data = (await res.json()) as {
    organic?: { title?: string; link?: string; snippet?: string }[];
  };
  return (data.organic ?? [])
    .filter((r) => typeof r.link === "string" && r.link.startsWith("http"))
    .map((r) => ({ title: r.title ?? r.link!, url: r.link!, snippet: (r.snippet ?? "").slice(0, 500) }));
}

export class OpenAICompatibleProvider implements AIProvider {
  readonly name = "openai-compatible";
  constructor(private env: ChatEnv) {}

  private searchImpl(): ((q: string) => Promise<Evidence[]>) | null {
    switch ((this.env.SEARCH_PROVIDER ?? "").toLowerCase()) {
      case "tavily":
        return (q) => tavilySearch(this.env, q);
      case "brave":
        return (q) => braveSearch(this.env, q);
      case "serper":
        return (q) => serperSearch(this.env, q);
      default:
        return null; // no search key -> everything lands unverifiable by the hard rule
    }
  }

  async extractClaims(turnText: string, priorClaimTexts: string[]): Promise<ExtractedClaim[]> {
    const p = extractionPrompt(turnText, priorClaimTexts);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return parseExtraction(await chatJson(this.env, p.system, p.user, attempt === 0 ? 900 : 2200));
      } catch (e) {
        if (attempt === 1) throw e;
      }
    }
    throw new Error("unreachable");
  }

  async buildSearchQuery(claimText: string): Promise<string> {
    const p = searchQueryPrompt(claimText);
    try {
      const raw = await chatJson(this.env, p.system, p.user, 120);
      const q = (JSON.parse(raw) as { query?: string }).query;
      if (typeof q === "string" && q.trim()) return q.trim().slice(0, 120);
    } catch {
      // fall through to the deterministic fallback query
    }
    return claimText.split(/\s+/).slice(0, 8).join(" ");
  }

  async search(query: string): Promise<Evidence[]> {
    const impl = this.searchImpl();
    if (!impl) return [];
    return impl(query);
  }

  async verifyClaim(
    claimText: string,
    evidence: Evidence[],
    opts?: { previousVerdict?: string | null; isRecheck?: boolean }
  ): Promise<VerdictResult> {
    const p = verifyPrompt(claimText, evidence, opts ?? {});
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return parseVerdict(await chatJson(this.env, p.system, p.user, 600));
      } catch (e) {
        if (attempt === 1) throw e;
      }
    }
    throw new Error("unreachable");
  }

  // ---- Stage 4: judge + fallacies ----
  async judgeRound(topic: string, round: number, turns: JudgeTurnInput[]): Promise<RoundJudgeOutput> {
    const p = roundJudgePrompt(topic, round, turns);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await chatJson(this.env, p.system, p.user, attempt === 0 ? 2000 : 3000);
        return validateJudgeRoundOutput(raw);
      } catch (e) {
        if (attempt === 1) throw e;
      }
    }
    throw new Error("unreachable");
  }

  async detectFallacies(turnText: string): Promise<FallacyItem[]> {
    const p = fallaciesPrompt(turnText);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await chatJson(this.env, p.system, p.user, attempt === 0 ? 900 : 1600);
        return validateFallacies(raw);
      } catch (e) {
        if (attempt === 1) throw e;
      }
    }
    throw new Error("unreachable");
  }
}
