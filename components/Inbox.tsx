"use client";

import { useEffect, useMemo, useState } from "react";
import type { AgentDecision, MockComment, ToolTransport } from "@/lib/types";
import CommentList from "./CommentList";
import DecisionCard from "./DecisionCard";
import PendingQueue, { type ApprovalStatus } from "./PendingQueue";

type DecisionKey = string;
const keyFor = (commentId: string, ragEnabled: boolean) => `${commentId}::${ragEnabled ? "rag" : "norag"}`;

export default function Inbox({ comments }: { comments: MockComment[] }) {
  const [selectedId, setSelectedId] = useState<string>(comments[0]?.id ?? "");
  const [ragEnabled, setRagEnabled] = useState(true);
  const [transport, setTransport] = useState<ToolTransport>("local");
  const [decisions, setDecisions] = useState<Record<DecisionKey, AgentDecision>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"inbox" | "queue">("inbox");
  const [approvals, setApprovals] = useState<Record<string, ApprovalStatus>>({});
  const [serverInfo, setServerInfo] = useState<{ liveModeAvailable: boolean; mcpServerBuilt: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/agent")
      .then((r) => r.json())
      .then(setServerInfo)
      .catch(() => setServerInfo({ liveModeAvailable: false, mcpServerBuilt: false }));

    const saved = typeof window !== "undefined" ? window.localStorage.getItem("sra-approvals") : null;
    if (saved) {
      try {
        setApprovals(JSON.parse(saved));
      } catch {
        /* ignore corrupt storage */
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("sra-approvals", JSON.stringify(approvals));
    }
  }, [approvals]);

  const selectedComment = comments.find((c) => c.id === selectedId) ?? null;
  const currentDecision = selectedComment ? decisions[keyFor(selectedComment.id, ragEnabled)] : undefined;
  const otherRagDecision = selectedComment ? decisions[keyFor(selectedComment.id, !ragEnabled)] : undefined;
  const [compareMode, setCompareMode] = useState(false);

  const pendingItems = useMemo(() => {
    const byComment = new Map<string, AgentDecision>();
    for (const decision of Object.values(decisions)) {
      if (decision.finalAction === "escalate") byComment.set(decision.commentId, decision);
    }
    return Array.from(byComment.values());
  }, [decisions]);

  const pendingCount = pendingItems.filter((d) => (approvals[d.commentId] ?? "pending") === "pending").length;

  async function runAgent() {
    if (!selectedComment) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentId: selectedComment.id, ragEnabled, transport }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Agent run failed");
      setDecisions((prev) => ({ ...prev, [keyFor(selectedComment.id, ragEnabled)]: data as AgentDecision }));
      if ((data as AgentDecision).finalAction === "escalate") {
        setApprovals((prev) => (prev[selectedComment.id] ? prev : { ...prev, [selectedComment.id]: "pending" }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  function statusFor(id: string) {
    const decision = decisions[keyFor(id, true)] ?? decisions[keyFor(id, false)];
    const escalated = decision?.finalAction === "escalate";
    const resolved = escalated && approvals[id] && approvals[id] !== "pending";
    return { hasRun: Boolean(decision), escalated, resolved: Boolean(resolved) };
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-ink-200 bg-white px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-ink-900">Social Reply Agent</h1>
          <p className="text-xs text-ink-500">
            Agent loop &middot; tool use &middot; RAG &middot; guardrails &middot; evals — Lumen Skincare demo
          </p>
        </div>
        <div className="flex items-center gap-3">
          {serverInfo && (
            <span
              className={`text-xs font-semibold px-2 py-1 rounded ${
                serverInfo.liveModeAvailable ? "bg-emerald-100 text-emerald-700" : "bg-ink-100 text-ink-600"
              }`}
              title={
                serverInfo.liveModeAvailable
                  ? "ANTHROPIC_API_KEY detected — calling the real Claude API"
                  : "No ANTHROPIC_API_KEY — running a deterministic mock agent"
              }
            >
              {serverInfo.liveModeAvailable ? "● live Claude API" : "● mock mode"}
            </span>
          )}
          <nav className="flex rounded-lg bg-ink-100 p-1">
            <button
              onClick={() => setView("inbox")}
              className={`px-3 py-1.5 text-sm font-semibold rounded-md ${view === "inbox" ? "bg-white shadow text-ink-900" : "text-ink-500"}`}
            >
              Inbox
            </button>
            <button
              onClick={() => setView("queue")}
              className={`px-3 py-1.5 text-sm font-semibold rounded-md relative ${view === "queue" ? "bg-white shadow text-ink-900" : "text-ink-500"}`}
            >
              Pending Approval
              {pendingCount > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center text-[10px] font-bold bg-amber-500 text-white rounded-full h-4 w-4">
                  {pendingCount}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      {view === "queue" ? (
        <main className="flex-1 max-w-3xl w-full mx-auto">
          <PendingQueue
            items={pendingItems}
            comments={comments}
            approvals={approvals}
            onDecide={(id, status) => setApprovals((prev) => ({ ...prev, [id]: status }))}
          />
        </main>
      ) : (
        <main className="flex-1 flex overflow-hidden">
          <aside className="w-80 shrink-0 border-r border-ink-200 bg-white overflow-y-auto">
            <CommentList comments={comments} selectedId={selectedId} onSelect={setSelectedId} statusFor={statusFor} />
          </aside>

          <section className="flex-1 overflow-y-auto p-6 space-y-4">
            {selectedComment && (
              <>
                <div className="border border-ink-200 rounded-xl bg-white p-4">
                  <div className="text-xs text-ink-500 font-medium mb-1">
                    {selectedComment.author} · {selectedComment.platform} · {selectedComment.type}
                  </div>
                  <p className="text-ink-900">{selectedComment.text}</p>
                </div>

                <div className="flex flex-wrap items-center gap-4 border border-ink-200 rounded-xl bg-white p-4">
                  <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
                    <input type="checkbox" checked={ragEnabled} onChange={(e) => setRagEnabled(e.target.checked)} />
                    RAG grounding {ragEnabled ? "on" : "off"}
                  </label>

                  <label
                    className="flex items-center gap-2 text-sm font-medium text-ink-700"
                    title={
                      serverInfo && !serverInfo.liveModeAvailable
                        ? "MCP transport only takes effect in live mode (set ANTHROPIC_API_KEY) — mock mode always uses local heuristics."
                        : undefined
                    }
                  >
                    Tool transport
                    <select
                      value={transport}
                      onChange={(e) => setTransport(e.target.value as ToolTransport)}
                      disabled={Boolean(serverInfo && !serverInfo.mcpServerBuilt)}
                      className="border border-ink-300 rounded px-2 py-1 text-sm disabled:opacity-50"
                    >
                      <option value="local">Direct (local function)</option>
                      <option value="mcp">MCP server (stdio)</option>
                    </select>
                  </label>
                  {serverInfo && !serverInfo.liveModeAvailable && transport === "mcp" && (
                    <span className="text-xs text-ink-400">(no effect in mock mode)</span>
                  )}

                  <button
                    onClick={runAgent}
                    disabled={loading}
                    className="ml-auto px-4 py-2 text-sm font-semibold rounded-lg bg-ink-900 text-white hover:bg-ink-800 disabled:opacity-50"
                  >
                    {loading ? "Running…" : "Run agent"}
                  </button>

                  {otherRagDecision && (
                    <button
                      onClick={() => setCompareMode((v) => !v)}
                      className="px-3 py-2 text-sm font-semibold rounded-lg bg-sky-100 text-sky-800 hover:bg-sky-200"
                    >
                      {compareMode ? "Hide" : "Show"} before/after RAG
                    </button>
                  )}
                </div>

                {error && (
                  <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</div>
                )}

                {compareMode && otherRagDecision && currentDecision ? (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <DecisionCard
                      decision={ragEnabled ? otherRagDecision : currentDecision}
                      title="Before RAG (no grounding)"
                    />
                    <DecisionCard
                      decision={ragEnabled ? currentDecision : otherRagDecision}
                      title="After RAG (grounded in brand docs)"
                    />
                  </div>
                ) : currentDecision ? (
                  <DecisionCard decision={currentDecision} />
                ) : (
                  <div className="text-sm text-ink-500 border border-dashed border-ink-300 rounded-xl p-8 text-center">
                    Run the agent to see which tools it calls, why, and what it decides.
                  </div>
                )}
              </>
            )}
          </section>
        </main>
      )}
    </div>
  );
}
