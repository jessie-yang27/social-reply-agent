export interface RiskCheck {
  risky: boolean;
  reasons: string[];
}

const HEALTH_SAFETY_PATTERN =
  /\b(rash|burn(?:ing)?|allerg\w*|hospital|reaction|hives|swell\w*|blister|bleeding|inject\w*|overdose)\b/i;
const MEDICAL_QUESTION_PATTERN = /\b(pregnan\w*|breastfeed\w*|doctor|medication|interact\w* with)\b/i;
const LEGAL_PATTERN = /\b(lawyer|attorney|sue|lawsuit|legal action|chargeback|fda|regulator\w*|cease and desist)\b/i;

function isShouting(text: string): boolean {
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (letters.length < 8) return false;
  const upper = letters.replace(/[^A-Z]/g, "");
  return upper.length / letters.length > 0.6;
}

function hasThreateningPunctuation(text: string): boolean {
  return /!{2,}/.test(text);
}

/**
 * Deterministic, pre-model risk check. This is intentionally simple
 * pattern-matching, not a model call: guardrails should be predictable and
 * auditable, not another place where the model can reason its way out of a
 * brand-safety rule. See brand-tone-guide.md's "non-negotiable" language for
 * the policy this encodes.
 */
export function detectRisk(text: string): RiskCheck {
  const reasons: string[] = [];

  if (HEALTH_SAFETY_PATTERN.test(text)) {
    reasons.push("mentions a possible physical reaction (health/safety)");
  }
  if (MEDICAL_QUESTION_PATTERN.test(text)) {
    reasons.push("asks a medical question the brand can't answer");
  }
  if (LEGAL_PATTERN.test(text)) {
    reasons.push("mentions legal action or a regulator");
  }
  if (isShouting(text) && hasThreateningPunctuation(text)) {
    reasons.push("angry/shouting tone (all-caps + repeated exclamation points)");
  }

  return { risky: reasons.length > 0, reasons };
}
