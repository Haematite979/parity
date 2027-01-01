import { getEnv } from "../db";
import { type AIProvider } from "./provider";
import { MockProvider } from "./mock";
import { OpenAICompatibleProvider } from "./openai-compatible";

export function getProvider(): AIProvider {
  const env = getEnv();
  switch ((env.LLM_PROVIDER ?? "mock").toLowerCase()) {
    case "zai":
    case "openai":
    case "openai-compatible": {
      // Z.ai and OpenAI both speak the OpenAI chat-completions dialect;
      // only the base URL/model differ. Configure via LLM_API_BASE.
      return new OpenAICompatibleProvider(env);
    }
    case "mock":
    default:
      return new MockProvider();
  }
}

export { MockProvider } from "./mock";
export { OpenAICompatibleProvider } from "./openai-compatible";
export type {
  AIProvider,
  Evidence,
  ExtractedClaim,
  Verdict,
  VerdictResult,
  ClaimKind,
  VerifyOptions,
} from "./provider";
export { MAX_CLAIMS_PER_TURN, normalizeClaim, parseExtraction, parseVerdict } from "./provider";
export * from "./prompts";
