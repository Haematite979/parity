// Deterministic scoring math. The LLM judges argument quality; THIS module
// owns every number. Pure functions — unit-testable outside the Worker.
import type { ClaimView } from "./ai/pipeline";

import { stripJsonFences, type FallacyItem, type RoundJudgeOutput } from "./ai/provider";
export type { FallacyItem, RoundJudgeOutput };

export type Side = "for" | "against";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const roundHalf = (v: number) => Math.round(v * 2) / 2;

/**
 * Facts score (/50), computed from verdicts — the judge never does math.
 * base 50; false -8x relevance, misleading -4x, unverifiable -1x, true +1x.
 * Duplicate claims and trivial claims (relevance < 0.2) score nothing.
 */
export function computeFactsScore(claimsForSide: ClaimView[]): { facts: number; breakdown: string } {
  let score = 50;
  const parts: string[] = [];
  for (const c of claimsForSide) {
    if (!c.checkable || c.status !== "done" || !c.verdict) continue;
    if (c.duplicateOf) {
      parts.push(`repeat claim: no effect`);
      continue;
    }
    const rel = c.relevance ?? 0.5;
    if (rel < 0.2) {
      parts.push(`trivial claim: no effect`);
      continue;
    }
    let delta = 0;
    if (c.verdict === "false") delta = -8 * rel;
    else if (c.verdict === "misleading") delta = -4 * rel;
    else if (c.verdict === "unverifiable") delta = -1 * rel;
    else if (c.verdict === "true") delta = 1 * rel;
    score += delta;
    parts.push(`${c.verdict} x${rel.toFixed(2)}: ${delta >= 0 ? "+" : ""}${delta.toFixed(2)}`);
  }
  return {
    facts: roundHalf(clamp(score, 0, 50)),
    breakdown: parts.length ? parts.join("; ") : "no scored claims",
  };
}

/** Fallacy score (/10): base 10, minor -2, major -4 per fallacy, floor 0. */
export function fallacyScore(items: FallacyItem[]): { score: number; deduction: number } {
  const deduction = items.reduce((acc, f) => acc + (f.severity === "major" ? 4 : 2), 0);
  return { score: clamp(10 - deduction, 0, 10), deduction };
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export interface ScoreTotals {
  facts: number;
  logicStructure: number;
  logicRebuttal: number;
  logicFallacies: number;
  total: number;
}

/**
 * Aggregate a side's final numbers.
 * - facts: from verdicts (code)
 * - logic_structure / logic_rebuttal: average of the per-round judge scores
 *   (0-20 each round)
 * - logic_fallacies: base 10 minus deductions across all of the side's turns
 */
export interface SideRoundScore {
  structure: number;
  rebuttal: number;
  notes: string;
}

export function aggregateSide(input: {
  claims: ClaimView[];
  fallacies: FallacyItem[];
  roundJudgeRows: SideRoundScore[]; // one per judged round, for this side
}): ScoreTotals {
  const facts = computeFactsScore(input.claims).facts;
  const structure = roundHalf(
    clamp(avg(input.roundJudgeRows.map((r) => clamp(r.structure, 0, 20))), 0, 20)
  );
  const rebuttal = roundHalf(
    clamp(avg(input.roundJudgeRows.map((r) => clamp(r.rebuttal, 0, 20))), 0, 20)
  );
  const fallacies = fallacyScore(input.fallacies).score;
  const total = roundHalf(facts + structure + rebuttal + fallacies);
  return {
    facts,
    logicStructure: structure,
    logicRebuttal: rebuttal,
    logicFallacies: fallacies,
    total,
  };
}

/** Winner by total; exact tie = draw (null). */
export function winnerFromTotals(
  forTotal: number,
  againstTotal: number
): "for" | "against" | null {
  if (forTotal > againstTotal) return "for";
  if (againstTotal > forTotal) return "against";
  return null;
}

export function validateJudgeRoundOutput(raw: unknown): RoundJudgeOutput {
  if (typeof raw === "string") raw = JSON.parse(stripJsonFences(raw));
  const obj = raw as Record<string, unknown>;
  const sideScore = (s: unknown): { structure: number; rebuttal: number; notes: string } => {
    const x = s as Record<string, unknown>;
    const structure = Number(x?.structure);
    const rebuttal = Number(x?.rebuttal);
    if (!Number.isFinite(structure) || !Number.isFinite(rebuttal)) {
      throw new Error("judge: missing numeric sub-scores");
    }
    return {
      structure: clamp(structure, 0, 20),
      rebuttal: clamp(rebuttal, 0, 20),
      notes: typeof x?.notes === "string" ? x.notes.slice(0, 800) : "",
    };
  };
  return { for: sideScore(obj?.for), against: sideScore(obj?.against) };
}

export function validateFallacies(raw: unknown): FallacyItem[] {
  if (typeof raw === "string") raw = JSON.parse(stripJsonFences(raw));
  const arr = (raw as { fallacies?: unknown[] })?.fallacies;
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 8).map((f) => {
    const x = f as Record<string, unknown>;
    const severity = x?.severity === "major" ? "major" : "minor";
    return {
      name: typeof x?.name === "string" ? x.name.slice(0, 120) : "unnamed fallacy",
      explanation: typeof x?.explanation === "string" ? x.explanation.slice(0, 500) : "",
      severity,
      quote: typeof x?.quote === "string" ? x.quote.slice(0, 200) : undefined,
    } as FallacyItem;
  });
}
