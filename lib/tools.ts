import type Anthropic from "@anthropic-ai/sdk";
import { lookUpPolicy } from "./kb";

export const TOOL_DEFINITIONS: Anthropic.Tool[] = [
  {
    name: "look_up_policy",
    description:
      "Look up canned policy information by topic from the internal knowledge base. Use this before drafting a reply that references shipping, returns, warranty, stock, or ingredients — UNLESS grounding context has already been provided to you under 'RETRIEVED CONTEXT', in which case prefer that.",
    input_schema: {
      type: "object",
      properties: {
        topic: {
          type: "string",
          description: "One of: returns, shipping, warranty, ingredients, stock. Free text also accepted.",
        },
      },
      required: ["topic"],
    },
  },
  {
    name: "draft_reply",
    description:
      "Finalize a public reply to the customer, in brand voice. Calling this ends the decision process — only call it once you're ready to post the final text.",
    input_schema: {
      type: "object",
      properties: {
        reply: {
          type: "string",
          description: "The exact reply text to post.",
        },
        cited_source: {
          type: "string",
          description:
            "What this reply is grounded in: a retrieved doc chunk, a look_up_policy result, or 'none' if purely conversational (e.g. thanking a compliment).",
        },
      },
      required: ["reply", "cited_source"],
    },
  },
  {
    name: "flag_for_human",
    description:
      "Escalate this comment to a human instead of replying publicly. Use for health/safety claims, medical questions, legal threats, or abusive tone, or anything you're not confident enough to answer.",
    input_schema: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description: "Why this needs human review.",
        },
        category: {
          type: "string",
          enum: ["health_safety", "legal", "abusive_tone", "low_confidence", "other"],
        },
      },
      required: ["reason", "category"],
    },
  },
];

export function executeLocalTool(name: string, input: Record<string, unknown>): unknown {
  switch (name) {
    case "look_up_policy":
      return { result: lookUpPolicy(String(input.topic ?? "")) };
    case "draft_reply":
      return { status: "recorded", reply: input.reply, cited_source: input.cited_source };
    case "flag_for_human":
      return { status: "escalated", reason: input.reason, category: input.category };
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
