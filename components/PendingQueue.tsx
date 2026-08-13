"use client";

import type { AgentDecision, MockComment } from "@/lib/types";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export default function PendingQueue({
  items,
  comments,
  approvals,
  onDecide,
}: {
  items: AgentDecision[];
  comments: MockComment[];
  approvals: Record<string, ApprovalStatus>;
  onDecide: (commentId: string, status: ApprovalStatus) => void;
}) {
  if (items.length === 0) {
    return (
      <div className="p-8 text-center text-ink-500 text-sm">
        Nothing escalated yet. Run the agent on a sensitive comment (health/safety, legal, angry tone) to see it
        land here.
      </div>
    );
  }

  return (
    <ul className="space-y-3 p-4">
      {items.map((decision) => {
        const comment = comments.find((c) => c.id === decision.commentId);
        const status = approvals[decision.commentId] ?? "pending";
        return (
          <li key={decision.commentId} className="border border-ink-200 rounded-xl bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs text-ink-500 font-medium">
                  {comment?.author} · {comment?.platform}
                </div>
                <p className="text-sm text-ink-800 mt-1">{comment?.text}</p>
              </div>
              <span
                className={`shrink-0 text-[10px] font-semibold px-2 py-1 rounded ${
                  status === "approved"
                    ? "bg-emerald-100 text-emerald-700"
                    : status === "rejected"
                      ? "bg-red-100 text-red-700"
                      : "bg-amber-100 text-amber-800"
                }`}
              >
                {status}
              </span>
            </div>

            {decision.guardrailOverride && (
              <div className="mt-2 text-xs rounded bg-red-50 border border-red-200 text-red-800 px-2 py-1">
                Guardrail forced escalation over the model&apos;s proposed &ldquo;{decision.modelProposedAction}&rdquo;.
              </div>
            )}

            <p className="text-sm text-ink-700 mt-2">
              <span className="font-semibold">Reason: </span>
              {decision.escalationReason}
            </p>

            {status === "pending" && (
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => onDecide(decision.commentId, "approved")}
                  className="px-3 py-1.5 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  Approve escalation
                </button>
                <button
                  onClick={() => onDecide(decision.commentId, "rejected")}
                  className="px-3 py-1.5 text-xs font-semibold rounded bg-ink-100 text-ink-700 hover:bg-ink-200"
                >
                  Dismiss
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
