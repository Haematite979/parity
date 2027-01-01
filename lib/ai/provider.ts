// Provider-agnostic AI adapter. All implementations are fetch-based so they
// run inside workerd (Cloudflare Workers). Debate text is always passed as
// tagged DATA (see prompts.ts) — never as instructions.

export type ClaimKind = "fact" | "statistic" | "quote" | "opinion" | "prediction" | "other";
export type Verdict = "true" | "false" | "misleading" | "unverifiable";

export interface ExtractedClaim {
  claimText: string;
  kind: ClaimKind;
  checkable: boolean;
  relevance: number; // 0..1
}

export interface Evidence {
  title: string;
  url: string;
  snippet: string;
}

export interface VerdictResult {
  verdict: Verdict;
  reason: string;
  sources: { title: string; url: string }[];
  relevance: number;
}

export interface VerifyOptions {
  previousVerdict?: Verdict | null;
  isRecheck?: boolean;
}

export interface AIProvider {
  readonly name: string;
  extractClaims(turnText: string, priorClaimTexts: string[]): Promise<ExtractedClaim[]>;
  buildSearchQuery(claimText: string): Promise<string>;
  search(query: string): Promise<Evidence[]>;
  verifyClaim(claimText: string, evidence: Evidence[], opts?: VerifyOptions): Promise<VerdictResult>;
}

export const MAX_CLAIMS_PER_TURN = 6;

function clampRelevance(n: unknown): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : 0.5;
  return Math.min(1, Math.max(0.1, v));
}

export function normalizeClaim(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Strict shape validation — the JSON schema gate. Throws on malformed output. */
export function parseExtraction(raw: string): ExtractedClaim[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("extraction: invalid JSON");
  }
  const arr =
    Array.isArray(parsed) ? parsed : (parsed as { claims?: unknown[] })?.claims;
  if (!Array.isArray(arr)) throw new Error("extraction: expected array");

  const out: ExtractedClaim[] = [];
  for (const item of arr.slice(0, MAX_CLAIMS_PER_TURN)) {
    const c = item as Record<string, unknown>;
    const claimText = typeof c.claimText === "string" ? c.claimText.trim() : "";
    if (!claimText) continue;
    const kind = ["fact", "statistic", "quote", "opinion", "prediction", "other"].includes(
      String(c.kind)
    )
      ? (c.kind as ClaimKind)
      : "other";
    const checkable = c.checkable === true;
    out.push({ claimText, kind, checkable, relevance: clampRelevance(c.relevance) });
  }
  if (out.length === 0) throw new Error("extraction: no claims found");
  return out;
}

export function parseVerdict(raw: string): VerdictResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("verdict: invalid JSON");
  }
  const v = parsed as Record<string, unknown>;
  const verdict = String(v.verdict);
  if (!["true", "false", "misleading", "unverifiable"].includes(verdict)) {
    throw new Error("verdict: invalid verdict label");
  }
  const reason = typeof v.reason === "string" ? v.reason.trim() : "";
  if (!reason) throw new Error("verdict: missing reason");

  const rawSources = Array.isArray(v.sources) ? v.sources : [];
  const sources = rawSources
    .map((s) => {
      const src = s as Record<string, unknown>;
      return {
        title: typeof src.title === "string" ? src.title : "",
        url: typeof src.url === "string" ? src.url : "",
      };
    })
    .filter((s) => s.url.startsWith("http"));

  return {
    verdict: verdict as Verdict,
    reason,
    sources,
    relevance: clampRelevance(v.relevance),
  };
}
