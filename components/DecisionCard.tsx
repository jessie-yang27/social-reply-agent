"use client";

import type { AgentDecision } from "@/lib/types";
import ToolCallTrace from "./ToolCallTrace";

const ACTION_STYLE: Record<string, string> = {
  reply: "bg-emerald-50 border-emerald-300 text-emerald-900",
  escalate: "bg-amber-50 border-amber-300 text-amber-900",
  ignore: "bg-ink-100 border-ink-300 text-ink-600",
};

const ACTION_LABEL: Record<string, string> = {
  reply: "Reply drafted",
  escalate: "Flagged for human review",
  ignore: "No action needed",
};

export default function DecisionCard({ decision, title }: { decision: AgentDecision; title?: string }) {
  return (
    <div className="border border-ink-200 rounded-xl bg-white p-4 space-y-4">
      {title && <h3 className="text-sm font-semibold text-ink-700">{title}</h3>}

      <div className="flex flex-wrap gap-2 text-xs">
        <span className="px-2 py-0.5 rounded bg-ink-800 text-white font-mono">{decision.mode === "live" ? "live API" : "mock"}</span>
        <span className="px-2 py-0.5 rounded bg-ink-100 text-ink-700 font-mono">
          RAG {decision.ragEnabled ? "on" : "off"}
        </span>
        <span className="px-2 py-0.5 rounded bg-ink-100 text-ink-700 font-mono">
          transport: {decision.transport}
        </span>
        <span className="px-2 py-0.5 rounded bg-ink-100 text-ink-700 font-mono">
          confidence {(decision.confidence * 100).toFixed(0)}%
        </span>
      </div>

      {decision.guardrailOverride && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          <strong>Guardrail override:</strong> the model proposed{" "}
          <span className="font-mono">{decision.modelProposedAction}</span>, but a brand-safety pattern forced
          escalation instead.
        </div>
      )}

      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-500 mb-2">Tool calls &amp; reasoning</h4>
        <ToolCallTrace toolCalls={decision.toolCalls} />
      </div>

      {decision.ragEnabled && (
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-500 mb-2">Retrieved context (RAG)</h4>
          {decision.retrievedChunks.length === 0 ? (
            <p className="text-sm text-ink-500 italic">No relevant chunks retrieved above the similarity floor.</p>
          ) : (
            <ul className="space-y-2">
              {decision.retrievedChunks.map((c, i) => (
                <li key={i} className="text-xs bg-sky-50 border border-sky-200 rounded-lg p-2">
                  <div className="font-semibold text-sky-800 mb-1">
                    {c.docTitle} <span className="font-mono text-sky-600">score {c.score.toFixed(2)}</span>
                  </div>
                  <p className="text-ink-700">{c.chunk}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className={`rounded-lg border p-3 ${ACTION_STYLE[decision.finalAction]}`}>
        <div className="text-xs font-semibold uppercase tracking-wide mb-1">{ACTION_LABEL[decision.finalAction]}</div>
        {decision.finalAction === "reply" && <p className="text-sm">{decision.replyText}</p>}
        {decision.finalAction === "escalate" && (
          <div className="text-sm space-y-1">
            <p>{decision.escalationReason}</p>
            {decision.escalationCategory && (
              <p className="font-mono text-xs opacity-70">category: {decision.escalationCategory}</p>
            )}
          </div>
        )}
        {decision.finalAction === "ignore" && <p className="text-sm">{decision.closingReasoning}</p>}
      </div>

      {decision.riskFlags.length > 0 && (
        <div className="text-xs text-ink-500">
          <span className="font-semibold">Risk flags: </span>
          {decision.riskFlags.join("; ")}
        </div>
      )}
    </div>
  );
}
