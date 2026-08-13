"use client";

import type { ToolCallRecord } from "@/lib/types";

const TOOL_LABEL: Record<string, string> = {
  look_up_policy: "look_up_policy()",
  draft_reply: "draft_reply()",
  flag_for_human: "flag_for_human()",
};

const TOOL_COLOR: Record<string, string> = {
  look_up_policy: "bg-sky-100 text-sky-800 border-sky-200",
  draft_reply: "bg-emerald-100 text-emerald-800 border-emerald-200",
  flag_for_human: "bg-amber-100 text-amber-800 border-amber-200",
};

export default function ToolCallTrace({ toolCalls }: { toolCalls: ToolCallRecord[] }) {
  if (toolCalls.length === 0) {
    return <p className="text-sm text-ink-500 italic">No tools called — model responded directly.</p>;
  }

  return (
    <ol className="space-y-3">
      {toolCalls.map((call, i) => (
        <li key={i} className="border border-ink-200 rounded-lg p-3 bg-white">
          {call.reasoning && (
            <p className="text-xs text-ink-500 italic mb-2">&ldquo;{call.reasoning}&rdquo;</p>
          )}
          <span
            className={`inline-block text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
              TOOL_COLOR[call.tool] ?? "bg-ink-100 text-ink-700 border-ink-200"
            }`}
          >
            {TOOL_LABEL[call.tool] ?? call.tool}
          </span>
          <pre className="text-xs mt-2 bg-ink-50 rounded p-2 overflow-x-auto text-ink-700">
            {JSON.stringify(call.input, null, 2)}
          </pre>
        </li>
      ))}
    </ol>
  );
}
