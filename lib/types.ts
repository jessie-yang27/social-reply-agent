export type Platform = "instagram" | "twitter" | "facebook";
export type MessageType = "comment" | "dm";

export interface MockComment {
  id: string;
  platform: Platform;
  type: MessageType;
  author: string;
  text: string;
  timestamp: string;
}

export type ToolName = "look_up_policy" | "draft_reply" | "flag_for_human";

export interface ToolCallRecord {
  tool: ToolName;
  input: Record<string, unknown>;
  output: unknown;
  /** Model's freeform reasoning text emitted immediately before this tool call. */
  reasoning?: string;
}

export type FinalAction = "reply" | "escalate" | "ignore";

export interface RagChunk {
  docId: string;
  docTitle: string;
  chunk: string;
  score: number;
}

export type AgentMode = "mock" | "live";
export type ToolTransport = "local" | "mcp";

export interface AgentDecision {
  commentId: string;
  mode: AgentMode;
  transport: ToolTransport;
  ragEnabled: boolean;
  toolCalls: ToolCallRecord[];
  retrievedChunks: RagChunk[];
  finalAction: FinalAction;
  replyText?: string;
  escalationReason?: string;
  escalationCategory?: string;
  riskFlags: string[];
  guardrailOverride: boolean;
  modelProposedAction?: FinalAction;
  confidence: number;
  closingReasoning?: string;
}

export interface EvalCase {
  id: string;
  text: string;
  expectedAction: FinalAction;
  note?: string;
}

export interface EvalResult {
  id: string;
  text: string;
  expectedAction: FinalAction;
  actualAction: FinalAction;
  correct: boolean;
  guardrailOverride: boolean;
}
