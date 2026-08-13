"use client";

import type { MockComment } from "@/lib/types";

const PLATFORM_LABEL: Record<string, string> = {
  instagram: "IG",
  twitter: "X",
  facebook: "FB",
};

export default function CommentList({
  comments,
  selectedId,
  onSelect,
  statusFor,
}: {
  comments: MockComment[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  statusFor: (id: string) => { hasRun: boolean; escalated: boolean; resolved: boolean };
}) {
  return (
    <ul className="divide-y divide-ink-200">
      {comments.map((c) => {
        const status = statusFor(c.id);
        const selected = c.id === selectedId;
        return (
          <li key={c.id}>
            <button
              onClick={() => onSelect(c.id)}
              className={`w-full text-left px-4 py-3 transition-colors ${
                selected ? "bg-ink-900 text-white" : "hover:bg-ink-100"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold uppercase tracking-wide ${selected ? "text-ink-300" : "text-ink-500"}`}>
                  {PLATFORM_LABEL[c.platform] ?? c.platform} · {c.type}
                </span>
                {status.hasRun && (
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                      status.escalated
                        ? status.resolved
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-800"
                        : selected
                          ? "bg-ink-700 text-ink-100"
                          : "bg-ink-200 text-ink-600"
                    }`}
                  >
                    {status.escalated ? (status.resolved ? "resolved" : "pending") : "done"}
                  </span>
                )}
              </div>
              <div className={`text-sm mt-1 ${selected ? "text-white" : "text-ink-800"}`}>
                <span className={`font-medium ${selected ? "text-white" : "text-ink-900"}`}>{c.author}</span>
              </div>
              <p className={`text-sm mt-0.5 line-clamp-2 ${selected ? "text-ink-200" : "text-ink-600"}`}>{c.text}</p>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
