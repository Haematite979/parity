export type Side = "for" | "against";
export type Phase = "opening" | "rebuttal" | "closing";

export const OTHER_SIDE: Record<Side, Side> = { for: "against", against: "for" };

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

export function generateRoomCode(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

export function coinTossSide(): Side {
  const bytes = new Uint8Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0] & 1 ? "against" : "for";
}

export interface PlannedTurn {
  turnNumber: number;
  round: number;
  phase: Phase;
  side: Side;
}

/**
 * rounds x 2 turns. Turns 1-2 = opening, last 2 = closing (rounds > 1),
 * middle = rebuttal. Odd turns go to the starter side.
 * rounds = 1 -> both turns are "opening" (no closing pair).
 */
export function buildTurnPlan(rounds: number, starter: Side): PlannedTurn[] {
  const plan: PlannedTurn[] = [];
  const total = rounds * 2;
  for (let t = 1; t <= total; t++) {
    const round = Math.ceil(t / 2);
    let phase: Phase = "rebuttal";
    if (round === 1) phase = "opening";
    else if (round === rounds && rounds > 1) phase = "closing";
    plan.push({
      turnNumber: t,
      round,
      phase,
      side: t % 2 === 1 ? starter : OTHER_SIDE[starter],
    });
  }
  return plan;
}

export function validateRoomSettings(input: {
  topic?: unknown;
  side?: unknown;
  rounds?: unknown;
  turnSeconds?: unknown;
  charLimit?: unknown;
}): string | null {
  const topic = typeof input.topic === "string" ? input.topic.trim() : "";
  if (topic.length < 3 || topic.length > 200) return "Topic must be 3-200 characters";
  if (input.side !== "for" && input.side !== "against") return "Side must be 'for' or 'against'";
  const rounds = Number(input.rounds);
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 5) return "Rounds must be 1-5";
  const turnSeconds = Number(input.turnSeconds);
  if (!Number.isInteger(turnSeconds) || turnSeconds < 30 || turnSeconds > 600)
    return "Turn time must be 30-600 seconds";
  const charLimit = Number(input.charLimit);
  if (!Number.isInteger(charLimit) || charLimit < 100 || charLimit > 2000)
    return "Char limit must be 100-2000";
  return null;
}
