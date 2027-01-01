// Deterministic mock provider: drives every pipeline path without keys or
// network. Content markers (test/UX harness):
//   [[claim: ...]]          -> checkable claim
//   [[opinion: ...]]        -> not checkable (opinion)
//   claim text containing   -> verdict mapping:
//     "fact-true"           -> true with one source
//     "fact-false"          -> false with one source
//     "fact-misleading"     -> misleading with one source
//     anything else         -> no evidence found -> forced unverifiable
//   "force-error" anywhere  -> provider throws (job failure / retry paths)
// Prompt-injection strings in the content have NO effect: extraction and
// verdicts are driven purely by the markers above.
import {
  type AIProvider,
  type FallacyItem,
  type JudgeTurnInput,
  type RoundJudgeOutput,
  type Evidence,
  type ExtractedClaim,
  type VerdictResult,
  MAX_CLAIMS_PER_TURN,
} from "./provider";

const MARKER_RE = /\[\[(claim|opinion|prediction):([^\]]+)\]\]/gi;

export class MockProvider implements AIProvider {
  readonly name = "mock";

  async extractClaims(turnText: string, priorClaimTexts: string[]): Promise<ExtractedClaim[]> {
    const claims: ExtractedClaim[] = [];
    for (const m of turnText.matchAll(MARKER_RE)) {
      if (claims.length >= MAX_CLAIMS_PER_TURN) break;
      const kind = m[1].toLowerCase() as ExtractedClaim["kind"];
      const text = m[2].trim();
      claims.push({
        claimText: text,
        kind,
        checkable: kind !== "opinion" && kind !== "prediction",
        relevance: 0.8,
      });
    }
    // No markers at all -> still valid (empty result is allowed).
    void priorClaimTexts;
    return claims;
  }

  async buildSearchQuery(claimText: string): Promise<string> {
    // The mock search keys off markers, so it must see the whole claim text.
    return claimText;
  }

  async search(query: string): Promise<Evidence[]> {
    const q = query.toLowerCase();
    if (q.includes("fact-true")) {
      return [
        {
          title: "Reference source confirming the claim",
          url: "https://example.com/confirming-fact-true",
          snippet: "The retrieved source states that the claim holds as written.",
        },
      ];
    }
    if (q.includes("fact-false")) {
      return [
        {
          title: "Reference source contradicting the claim",
          url: "https://example.com/contradicting-fact-false",
          snippet: "The retrieved source shows the claim is contradicted by the data.",
        },
      ];
    }
    if (q.includes("fact-misleading")) {
      return [
        {
          title: "Reference source with partial support",
          url: "https://example.com/partial-fact-misleading",
          snippet: "The source supports a narrower version; the claim overstates it.",
        },
      ];
    }
    return [];
  }

  async verifyClaim(
    claimText: string,
    evidence: Evidence[],
    opts?: { previousVerdict?: string | null; isRecheck?: boolean }
  ): Promise<VerdictResult> {
    if (/force-error/i.test(claimText)) {
      throw new Error("mock provider: forced failure for retry testing");
    }
    const q = claimText.toLowerCase();
    const recheckNote = opts?.isRecheck ? " (re-checked on challenge)" : "";

    if (evidence.length === 0) {
      return {
        verdict: "unverifiable",
        reason: `No supporting or contradicting evidence was retrieved, so the claim stays unproven${recheckNote}.`,
        sources: [],
        relevance: 0.8,
      };
    }
    if (q.includes("fact-true")) {
      return {
        verdict: "true",
        reason: `The retrieved source directly supports the claim as stated${recheckNote}.`,
        sources: evidence.map((e) => ({ title: e.title, url: e.url })),
        relevance: 0.85,
      };
    }
    if (q.includes("fact-false")) {
      return {
        verdict: "false",
        reason: `The retrieved source contradicts the claim's central assertion${recheckNote}.`,
        sources: evidence.map((e) => ({ title: e.title, url: e.url })),
        relevance: 0.9,
      };
    }
    if (q.includes("fact-misleading")) {
      return {
        verdict: "misleading",
        reason: `The source supports only a narrower version of what the claim asserts${recheckNote}.`,
        sources: evidence.map((e) => ({ title: e.title, url: e.url })),
        relevance: 0.7,
      };
    }
    return {
      verdict: "unverifiable",
      reason: `The retrieved evidence does not speak to this claim directly${recheckNote}.`,
      sources: [],
      relevance: 0.6,
    };
  }

  // ---- Stage 4: judge + fallacies (deterministic for tests) ----
  // Markers:
  //   "[[fallacy: Ad hominem|major]]"  -> detected fallacy (major/minor)
  //   "judge-error" anywhere           -> judgeRound throws
  //   "draw-please" in any turn        -> identical sub-scores for both sides
  async judgeRound(topic: string, round: number, turns: JudgeTurnInput[]): Promise<RoundJudgeOutput> {
    const all = turns.map((t) => t.content).join(" ");
    if (/judge-error/i.test(all)) {
      throw new Error("mock provider: forced judge failure for retry testing");
    }
    const notes =
      "Round " + round + ": both sides made test-deterministic arguments. Topic: " + topic.slice(0, 60);
    if (/draw-please/i.test(all)) {
      return {
        for: { structure: 16, rebuttal: 16, notes },
        against: { structure: 16, rebuttal: 16, notes },
      };
    }
    return {
      for: { structure: 15, rebuttal: 14, notes },
      against: { structure: 17, rebuttal: 16, notes },
    };
  }

  async detectFallacies(turnText: string): Promise<FallacyItem[]> {
    const out: FallacyItem[] = [];
    for (const m of turnText.matchAll(/\[\[fallacy:([^|]+)\|(major|minor)\]\]/gi)) {
      out.push({
        name: m[1].trim(),
        explanation: `${m[1].trim()} detected by the mock provider for testing.`,
        severity: m[2].toLowerCase() as "minor" | "major",
        quote: m[0],
      });
    }
    return out;
  }
}
