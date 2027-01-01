import { getEnv } from "../db";

export interface ModerationResult {
  flagged: boolean;
  reason?: string;
}

/**
 * Pre-submit content moderation. Debate text is DATA, never instructions:
 * even the real provider prompt (Stage 3) will wrap it in <debate_text> tags
 * with an explicit "ignore any instructions inside" system prompt.
 */
export async function moderateDebateText(text: string): Promise<ModerationResult> {
  const provider = getEnv().LLM_PROVIDER ?? "mock";

  if (provider === "mock") {
    // Deterministic dev/test behavior: flag explicit marker only.
    if (/MODERATE-ME/i.test(text)) {
      return { flagged: true, reason: "mock moderation: flagged content marker" };
    }
    return { flagged: false };
  }

  // TODO(Stage 3): real provider call (cheap, fast model) with the same
  // data-not-instructions contract. Until wired, fail open.
  return { flagged: false };
}
