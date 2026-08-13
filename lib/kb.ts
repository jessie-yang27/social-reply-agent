/**
 * Phase 1 knowledge base for the `look_up_policy` tool.
 *
 * This is deliberately a small, generic, static lookup table — NOT the real
 * brand docs in data/brand-docs/. It exists to show what an agent produces
 * before Phase 2's RAG grounding is wired in: vague or slightly-off answers
 * instead of ones cited to an actual source doc. See lib/rag.ts for the
 * grounded version used when RAG is enabled.
 */
export const MOCK_POLICY_KB: Record<string, string> = {
  returns:
    "We generally accept returns within a standard window if the item is in good condition — check the website for exact details.",
  shipping:
    "Shipping usually takes about a week domestically. International shipping is available to some regions.",
  warranty:
    "Most items are covered by a standard satisfaction guarantee.",
  stock:
    "Stock levels change often — sold-out items are usually restocked within a few weeks.",
  ingredients:
    "Our products use common skincare actives; check the product page for a full ingredient list.",
  tone: "Be warm and helpful.",
};

const TOPIC_ALIASES: Record<string, string> = {
  return: "returns",
  refund: "returns",
  ship: "shipping",
  delivery: "shipping",
  restock: "stock",
  "in stock": "stock",
  ingredient: "ingredients",
};

export function lookUpPolicy(topic: string): string {
  const key = topic.trim().toLowerCase();
  if (MOCK_POLICY_KB[key]) return MOCK_POLICY_KB[key];
  const aliased = TOPIC_ALIASES[key];
  if (aliased) return MOCK_POLICY_KB[aliased];
  return `No canned entry found for "${topic}" in the mock knowledge base. (This is expected — this KB only covers a handful of generic topics. Enable RAG to ground on the real brand docs instead.)`;
}
