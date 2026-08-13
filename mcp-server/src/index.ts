#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

/**
 * Standalone MCP server exposing the social-reply-agent's three tools.
 * Deliberately self-contained (its own tiny KB, no import from ../lib) so it
 * could be deployed and reused independently — e.g. by a Zendesk-triggered
 * version of the same agent — without pulling in the Next.js app.
 */

const MOCK_POLICY_KB: Record<string, string> = {
  returns: "We generally accept returns within a standard window if the item is in good condition — check the website for exact details.",
  shipping: "Shipping usually takes about a week domestically. International shipping is available to some regions.",
  warranty: "Most items are covered by a standard satisfaction guarantee.",
  stock: "Stock levels change often — sold-out items are usually restocked within a few weeks.",
  ingredients: "Our products use common skincare actives; check the product page for a full ingredient list.",
};

function lookUpPolicy(topic: string): string {
  const key = topic.trim().toLowerCase();
  return MOCK_POLICY_KB[key] ?? `No canned entry found for "${topic}" in the mock knowledge base.`;
}

const server = new Server(
  { name: "social-reply-agent-tools", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "look_up_policy",
      description:
        "Look up canned policy information by topic from the internal knowledge base (returns, shipping, warranty, stock, ingredients).",
      inputSchema: {
        type: "object",
        properties: { topic: { type: "string", description: "Policy topic, e.g. 'returns' or 'shipping'." } },
        required: ["topic"],
      },
    },
    {
      name: "draft_reply",
      description: "Finalize a public reply to the customer, in brand voice.",
      inputSchema: {
        type: "object",
        properties: {
          reply: { type: "string", description: "The exact reply text to post." },
          cited_source: { type: "string", description: "What this reply is grounded in." },
        },
        required: ["reply", "cited_source"],
      },
    },
    {
      name: "flag_for_human",
      description: "Escalate this comment to a human instead of replying publicly.",
      inputSchema: {
        type: "object",
        properties: {
          reason: { type: "string", description: "Why this needs human review." },
          category: {
            type: "string",
            enum: ["health_safety", "legal", "abusive_tone", "low_confidence", "other"],
          },
        },
        required: ["reason", "category"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  const input = (args ?? {}) as Record<string, unknown>;

  let result: unknown;
  switch (name) {
    case "look_up_policy":
      result = { result: lookUpPolicy(String(input.topic ?? "")) };
      break;
    case "draft_reply":
      result = { status: "recorded", reply: input.reply, cited_source: input.cited_source };
      break;
    case "flag_for_human":
      result = { status: "escalated", reason: input.reason, category: input.category };
      break;
    default:
      throw new Error(`Unknown tool: ${name}`);
  }

  return { content: [{ type: "text", text: JSON.stringify(result) }] };
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("MCP server failed to start:", err);
  process.exit(1);
});
