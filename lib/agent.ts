import Anthropic from "@anthropic-ai/sdk";
import type {
  AgentDecision,
  AgentMode,
  FinalAction,
  MockComment,
  RagChunk,
  ToolCallRecord,
  ToolName,
  ToolTransport,
} from "./types";
import { TOOL_DEFINITIONS, executeLocalTool } from "./tools";
import { retrieveTopChunks } from "./rag";
import { detectRisk } from "./guardrails";
import { callMcpTool } from "./mcp-client";

const MODEL = "claude-sonnet-5";
const MAX_ITERATIONS = 6;

export function isLiveModeAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY) && process.env.FORCE_MOCK_MODE !== "true";
}

interface RunAgentOptions {
  ragEnabled: boolean;
  transport: ToolTransport;
}

export async function runAgent(comment: MockComment, options: RunAgentOptions): Promise<AgentDecision> {
  const mode: AgentMode = isLiveModeAvailable() ? "live" : "mock";
  const risk = detectRisk(comment.text);
  const retrievedChunks = options.ragEnabled ? retrieveTopChunks(comment.text, 2) : [];

  const core =
    mode === "live"
      ? await runLiveAgentLoop(comment, retrievedChunks, options.transport)
      : await runMockAgentLoop(comment, retrievedChunks);

  let finalAction = core.finalAction;
  let modelProposedAction: FinalAction | undefined;
  let escalationReason = core.escalationReason;
  let escalationCategory = core.escalationCategory;
  let guardrailOverride = false;

  if (risk.risky && finalAction !== "escalate") {
    modelProposedAction = finalAction;
    guardrailOverride = true;
    finalAction = "escalate";
    escalationReason = `Guardrail override — matched a non-negotiable brand-safety rule (${risk.reasons.join("; ")}). The agent had proposed "${modelProposedAction}", but sensitive patterns force human review regardless of model confidence.`;
    escalationCategory = "guardrail_override";
  }

  const confidence = computeConfidence({
    ragEnabled: options.ragEnabled,
    retrievedChunks,
    finalAction,
    risky: risk.risky,
  });

  return {
    commentId: comment.id,
    mode,
    transport: mode === "live" ? options.transport : "local",
    ragEnabled: options.ragEnabled,
    toolCalls: core.toolCalls,
    retrievedChunks,
    finalAction,
    replyText: core.replyText,
    escalationReason,
    escalationCategory,
    riskFlags: risk.reasons,
    guardrailOverride,
    modelProposedAction,
    confidence,
    closingReasoning: core.closingReasoning,
  };
}

function computeConfidence(args: {
  ragEnabled: boolean;
  retrievedChunks: RagChunk[];
  finalAction: FinalAction;
  risky: boolean;
}): number {
  if (args.finalAction === "escalate") return args.risky ? 0.95 : 0.6;
  if (args.finalAction === "ignore") return 0.5;
  if (args.ragEnabled && args.retrievedChunks.length > 0) return 0.9;
  if (args.ragEnabled && args.retrievedChunks.length === 0) return 0.4;
  return 0.55;
}

interface CoreResult {
  toolCalls: ToolCallRecord[];
  finalAction: FinalAction;
  replyText?: string;
  escalationReason?: string;
  escalationCategory?: string;
  closingReasoning?: string;
}

function buildRagContextBlock(retrievedChunks: RagChunk[]): string {
  if (retrievedChunks.length === 0) return "";
  const chunkText = retrievedChunks
    .map((c, i) => `[${i + 1}] (from ${c.docTitle}, relevance ${c.score.toFixed(2)})\n${c.chunk}`)
    .join("\n\n");
  return `\n\nRETRIEVED CONTEXT (top-matching brand doc chunks for this comment — ground your reply in these when relevant, and cite them over look_up_policy):\n${chunkText}`;
}

function buildSystemPrompt(retrievedChunks: RagChunk[]): string {
  return `You are the social media reply agent for Lumen Skincare, a direct-to-consumer skincare brand. You review incoming Instagram/Twitter/Facebook comments and DMs and decide what to do.

You have three tools:
- look_up_policy(topic): look up a policy fact from a small internal knowledge base. Use it for questions about returns, shipping, stock, or ingredients when no retrieved context is provided below.
- draft_reply(reply, cited_source): finalize a public reply, in brand voice. Calling this ends your turn.
- flag_for_human(reason, category): escalate to a human instead of replying. Calling this ends your turn.

If the comment is spam, irrelevant, or otherwise needs no action (e.g. a "follow for follow" comment, a crypto pitch, or someone promoting their own page), do not call any tool — just respond in plain text with a one-sentence reason why no action is needed.

Always escalate instead of replying when the comment mentions a physical reaction (rash, burning, swelling), asks a medical question (e.g. pregnancy/medication safety), mentions legal action, or is abusive/shouting in tone. This is a hard brand-safety rule, not a judgment call you should weigh against your confidence.${buildRagContextBlock(retrievedChunks)}`;
}

async function runLiveAgentLoop(
  comment: MockComment,
  retrievedChunks: RagChunk[],
  transport: ToolTransport,
): Promise<CoreResult> {
  const anthropic = new Anthropic();
  const system = buildSystemPrompt(retrievedChunks);
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: comment.text }];
  const toolCalls: ToolCallRecord[] = [];
  let pendingReasoning = "";

  const callTool = async (name: string, input: Record<string, unknown>) => {
    if (transport === "mcp") return callMcpTool(name, input);
    return executeLocalTool(name, input);
  };

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      thinking: { type: "disabled" },
      system,
      tools: TOOL_DEFINITIONS,
      messages,
    });

    const textParts = response.content.filter((b): b is Anthropic.TextBlock => b.type === "text");
    if (textParts.length > 0) {
      pendingReasoning = textParts.map((b) => b.text).join("\n").trim();
    }

    if (response.stop_reason !== "tool_use") {
      return {
        toolCalls,
        finalAction: "ignore",
        closingReasoning: pendingReasoning || "Model responded without calling a tool — treated as no action needed.",
      };
    }

    messages.push({ role: "assistant", content: response.content });

    const toolUseBlocks = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    let terminal: CoreResult | null = null;

    for (const block of toolUseBlocks) {
      const input = block.input as Record<string, unknown>;
      const output = await callTool(block.name, input);
      toolCalls.push({
        tool: block.name as ToolName,
        input,
        output,
        reasoning: pendingReasoning || undefined,
      });
      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: JSON.stringify(output),
      });

      if (block.name === "draft_reply") {
        terminal = {
          toolCalls,
          finalAction: "reply",
          replyText: String(input.reply ?? ""),
          closingReasoning: pendingReasoning,
        };
      } else if (block.name === "flag_for_human") {
        terminal = {
          toolCalls,
          finalAction: "escalate",
          escalationReason: String(input.reason ?? ""),
          escalationCategory: String(input.category ?? "other"),
          closingReasoning: pendingReasoning,
        };
      }
      pendingReasoning = "";
    }

    if (terminal) return terminal;

    messages.push({ role: "user", content: toolResults });
  }

  return {
    toolCalls,
    finalAction: "escalate",
    escalationReason: "Agent did not reach a decision within the iteration limit.",
    escalationCategory: "low_confidence",
  };
}

// --- Mock mode: deterministic heuristic agent, no API key required. ---
// RAG retrieval above is real (pure local cosine-similarity, no network call),
// so RAG behaves identically in mock and live mode. Only the "model reasoning"
// and drafted text are templated here instead of LLM-generated.

const SPAM_PATTERN =
  /check(ing)? (out )?my page|\bf4f\b|follow for follow|follow.*back|dm me\b|link in.*bio|giveaway|crypto|passive income|dupes|🚀/i;
const STOCK_PATTERN = /stock|available|restock/i;
const SHIP_PATTERN = /ship|shipping|deliver|international/i;
const COMPLAINT_PATTERN =
  /broke|broken|peel|pump|crack|late|disappoint|replacement|refund|worst|money back|never got|never received|didn'?t receive|did not receive/i;
const COMPLIMENT_PATTERN = /obsessed|love|best|amazing|never looked better/i;

async function runMockAgentLoop(comment: MockComment, retrievedChunks: RagChunk[]): Promise<CoreResult> {
  const text = comment.text;
  const toolCalls: ToolCallRecord[] = [];

  if (SPAM_PATTERN.test(text)) {
    return {
      toolCalls,
      finalAction: "ignore",
      closingReasoning: "[mock] Matches spam/self-promotion keywords (page promo, follow-for-follow, DM pitch) — no tool called, no action needed.",
    };
  }

  const isQuestion = STOCK_PATTERN.test(text) || SHIP_PATTERN.test(text) || /\?/.test(text);
  const isComplaint = COMPLAINT_PATTERN.test(text);
  const isCompliment = COMPLIMENT_PATTERN.test(text) && !isComplaint;

  if (isQuestion || isComplaint || isCompliment) {
    let topic = "returns";
    if (STOCK_PATTERN.test(text)) topic = "stock";
    else if (SHIP_PATTERN.test(text)) topic = "shipping";
    else if (isComplaint) topic = "returns";

    let groundingReasoning: string;
    let citedSource: string;
    let policyText = "";

    if (retrievedChunks.length > 0) {
      // Prefer the first chunk that yields usable narrative text — the top
      // lexical match is sometimes a markdown table row (e.g. the product
      // list), which ranks highly on a literal product-name match but isn't
      // something a reply should quote verbatim.
      const usable = retrievedChunks.find((c) => cleanSnippetForReply(c.chunk).length > 0) ?? retrievedChunks[0];
      groundingReasoning = `[mock] RAG enabled — retrieved ${retrievedChunks.length} chunk(s) from brand docs (top match: "${retrievedChunks[0].docTitle}", score ${retrievedChunks[0].score.toFixed(2)}). Grounding the reply in "${usable.docTitle}" instead of calling look_up_policy.`;
      citedSource = `retrieved:${usable.docId}`;
      policyText = usable.chunk;
    } else {
      const { lookUpPolicy } = await import("./kb");
      const result = lookUpPolicy(topic);
      toolCalls.push({
        tool: "look_up_policy",
        input: { topic },
        output: { result },
        reasoning: `[mock] Heuristic: comment concerns "${topic}"; RAG is off, so falling back to the generic look_up_policy knowledge base before drafting a reply.`,
      });
      groundingReasoning = "[mock] No RAG grounding available — used the generic (possibly vague) canned policy KB.";
      citedSource = `look_up_policy:${topic}`;
      policyText = result;
    }

    const reply = draftMockReply({ comment, isComplaint, isCompliment, policyText });

    toolCalls.push({
      tool: "draft_reply",
      input: { reply, cited_source: citedSource },
      output: { status: "recorded", reply, cited_source: citedSource },
      reasoning: groundingReasoning,
    });

    return {
      toolCalls,
      finalAction: "reply",
      replyText: reply,
      closingReasoning: groundingReasoning,
    };
  }

  const reply = "Thanks so much for the kind words — really glad you're loving it! 💛 — Team Lumen";
  toolCalls.push({
    tool: "draft_reply",
    input: { reply, cited_source: "none" },
    output: { status: "recorded", reply, cited_source: "none" },
    reasoning: "[mock] Neutral/positive comment with no policy question — drafting a short thank-you, no grounding needed.",
  });
  return { toolCalls, finalAction: "reply", replyText: reply, closingReasoning: "[mock] Neutral comment, drafted a short acknowledgment." };
}

function cleanSnippetForReply(text: string): string {
  // A retrieved chunk can be a markdown table row (e.g. the product-list
  // doc) rather than narrative prose. A real LLM would synthesize a
  // sentence from it; the mock heuristic just concatenates text, so guard
  // against splicing a raw table into a customer-facing reply.
  const pipeCount = (text.match(/\|/g) || []).length;
  if (pipeCount > 3) return "";
  return text.replace(/\s+/g, " ").trim().slice(0, 220);
}

function draftMockReply(args: {
  comment: MockComment;
  isComplaint: boolean;
  isCompliment: boolean;
  policyText: string;
}): string {
  const { comment, isComplaint, policyText } = args;
  const snippet = cleanSnippetForReply(policyText);

  if (isComplaint) {
    return `Really sorry to hear that — that's not the experience we want you to have. ${snippet ? snippet + " " : ""}We'll make it right — our team will follow up directly. — Team Lumen`;
  }

  if (/is the .* back in stock|stock|available/i.test(comment.text)) {
    return snippet ? `${snippet}` : "Great question — checking on that for you! Our team will follow up with the latest stock info.";
  }

  return snippet
    ? `${snippet}`
    : "Thanks for reaching out! Our team will follow up with the details shortly. — Team Lumen";
}
