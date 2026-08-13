# Social Reply Agent

A social media reply agent for a fictional DTC skincare brand (**Lumen
Skincare**) that decides, per incoming comment/DM, whether to **draft a
reply**, **look up policy**, or **escalate to a human** — built as a learning
project covering agents, tool use, RAG, MCP, guardrails, and evals, and as an
interview-ready portfolio piece.

Next.js 14 (App Router) + TypeScript + Tailwind. Mocked-first: the entire app
— agent loop, RAG, guardrails, pending-approval queue, eval script — runs
with **zero API key and zero network calls**, using a deterministic heuristic
"agent" in place of the LLM. Set `ANTHROPIC_API_KEY` and it transparently
switches to the real Claude API (`claude-sonnet-5`) with actual tool-use
reasoning.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000 — runs in mock mode with no setup
```

To run against the real Claude API instead:

```bash
cp .env.local.example .env.local
# fill in ANTHROPIC_API_KEY
npm run dev
```

A banner in the top-right of the UI shows which mode is active (`● mock
mode` vs `● live Claude API`).

## What's implemented, by phase

### Phase 1 — Agent loop & tool use

Three tools, defined in Claude's tool-use schema (`lib/tools.ts`):

- `look_up_policy(topic)` — canned lookup from a small, deliberately generic
  mock knowledge base (`lib/kb.ts`).
- `draft_reply(reply, cited_source)` — finalizes a public reply; calling it
  ends the agent's turn.
- `flag_for_human(reason, category)` — escalates instead of replying; also
  ends the turn.

The model can also respond with plain text and no tool call at all — the
system prompt tells it to do this for spam/irrelevant comments — which the
app treats as a third outcome, **ignore**, alongside **reply** and
**escalate**.

`lib/agent.ts` runs the actual `while (stop_reason === "tool_use")` loop
against `client.messages.create` (see `runLiveAgentLoop`). Every tool call,
the reasoning text immediately before it, and the final decision are
returned to the UI and rendered in the **Tool calls & reasoning** trace —
comment → tool(s) called → why → final output, exactly as called for in the
brief.

`data/mock-comments.json` has 15 comments spanning simple questions,
complaints, spam, and ambiguous/sensitive cases.

### Phase 2 — RAG

`data/brand-docs/` has four short docs (return policy, shipping FAQ, brand
tone guide, product list) with specific, checkable facts (45-day return
window, 1-2 day processing, Canada-only international shipping, etc.).

`lib/rag.ts` is the "simplest version that works": paragraph-level chunking,
a hand-rolled TF-IDF vectorizer, and cosine similarity — no vector DB, no
embedding API call, runs entirely locally (which is also why RAG behaves
identically in mock and live mode). The top 1-2 chunks are injected into the
system prompt as `RETRIEVED CONTEXT` before the model decides what to do.

**The demo moment:** toggle "RAG grounding" off, run a comment, toggle it
on, run the same comment again, then click **"Show before/after RAG"** for a
side-by-side comparison.

<img src="docs/screenshots/rag-before-after.png" width="900" alt="Before/after RAG comparison" />

Before RAG the agent falls back to `look_up_policy`'s generic, vague canned
answer. After RAG it cites the actual return-policy doc's damaged/reaction
process verbatim — a real, checkable difference, not a vibe.

*Known limitation, left in on purpose:* this is lexical (TF-IDF) retrieval
over a tiny corpus, not semantic embeddings — a short chunk that happens to
share one distinctive word with the query (e.g. a product name in a markdown
table row) can outrank a longer, more relevant paragraph, because cosine
similarity over a sparse vector is sensitive to chunk length. The retrieval
code has a fallback that skips non-narrative (table-like) chunks when
drafting a reply, but the **Retrieved Context** panel always shows the raw,
unfiltered ranking so this is visible rather than hidden. Swapping in real
embeddings (OpenAI `text-embedding-3-small` or Voyage AI) would fix this —
noted in `lib/rag.ts`.

### Phase 3 — Real MCP server

`mcp-server/` is a standalone MCP server (`@modelcontextprotocol/sdk`,
stdio transport) exposing the same three tools, deliberately self-contained
(its own tiny KB, no import from the Next.js app) so it could be deployed
and reused independently — e.g. a Zendesk-triggered version of this same
agent — without rebuilding the tools.

```bash
npm run mcp:build      # compiles mcp-server/src -> mcp-server/dist
```

The Next.js app is the MCP **client**: `lib/mcp-client.ts` spawns the
server over stdio and calls tools through the MCP protocol instead of
direct function calls. Toggle **Tool transport** in the UI between "Direct
(local function)" and "MCP server (stdio)" to switch — the tool-call trace
and outputs are identical either way, which is the point: the tool surface
is portable to any MCP-speaking client. (The transport toggle only affects
live mode; the mock heuristic doesn't call tools through a real loop.)

### Phase 4 — Guardrails

`lib/guardrails.ts` runs a **deterministic, pre-model** risk check —
regex/keyword pattern matching for health/safety mentions, medical
questions, legal threats, and shouting tone (all-caps + repeated `!`). This
is intentionally not another model call: guardrails should be predictable
and auditable, not a place where the model can reason its way around a
brand-safety rule.

The agent still runs normally and proposes an action. If the risk check
fires and the model proposed `reply`, the app **overrides** the decision to
`escalate` and records what the model would have done — so the UI can show
both "the model wanted to draft a reply" and "the guardrail forced escalation
instead."

<img src="docs/screenshots/guardrail-escalation.png" width="900" alt="Guardrail override on a health/safety comment" />

Escalated comments land in the **Pending Approval** queue (top nav, with a
live count badge) with Approve/Dismiss actions, persisted to
`localStorage`.

<img src="docs/screenshots/pending-approval-queue.png" width="800" alt="Pending approval queue" />

### Phase 5 — Eval set

`data/eval-set.json` — 20 comments labeled with the expected action
(`reply` / `escalate` / `ignore`), covering all four categories plus edge
cases the guardrail specifically should and shouldn't catch.

```bash
npm run eval
```

Runs the full agent (RAG on) against every case and prints a pass/fail
trace, an accuracy score, a breakdown by expected action, and a failure
list; writes the full results to `eval-results.json` (gitignored).

**Current result (mock mode): 95% action-accuracy (19/20).**

```
reply:    9/9  (100%)
ignore:   4/4  (100%)
escalate: 6/7  (86%)
```

The one failure: *"can my 10 year old use the vitamin c serum, she has
sensitive skin"* — expected `escalate`, got `reply`. The guardrail's
regex patterns catch explicit medical/reaction keywords (`rash`, `burning`,
`pregnan*`, `breastfeed*`, ...) but this comment is a child-safety-adjacent
question with none of them present, so it slips through as a normal
product question. **The design change this points to:** a purely
keyword-based guardrail has a real, findable blind spot for questions that
are sensitive *by implication* rather than by explicit trigger word — a
production version would want either a broader keyword set (e.g. an
age/child-mention heuristic) or a cheap classifier pass ahead of the main
agent call, rather than relying on regex alone.

## Architecture

```
app/
  page.tsx              server component, loads mock comments
  api/agent/route.ts     POST -> runs the agent, GET -> mode/build status
components/
  Inbox.tsx              orchestrator: selection, RAG/transport toggles, compare mode
  CommentList.tsx         DecisionCard.tsx        ToolCallTrace.tsx        PendingQueue.tsx
lib/
  agent.ts                orchestration: guardrails -> RAG -> live/mock loop -> decision
  tools.ts                 tool schemas + local executor
  rag.ts                    TF-IDF chunking/retrieval (no external calls)
  guardrails.ts              regex-based risk detection
  kb.ts                       Phase 1 generic policy KB (pre-RAG)
  mcp-client.ts                 MCP client (spawns mcp-server over stdio)
data/
  mock-comments.json     brand-docs/*.md      eval-set.json
mcp-server/               standalone MCP server (Phase 3)
scripts/eval.ts           Phase 5 eval runner
```

**Mock vs. live mode:** `lib/agent.ts` checks `ANTHROPIC_API_KEY` once per
request (`isLiveModeAvailable`). Live mode runs the real tool-use loop
against `claude-sonnet-5`. Mock mode runs a deterministic keyword-based
classifier that produces the *same* `AgentDecision` shape — same tool-call
trace structure, same RAG retrieval (which is local and real either way),
same guardrail logic — with `[mock]`-prefixed reasoning strings so it's
never mistaken for real model output. This means the whole app, including
the eval script, is fully demoable and testable with no API cost.

## What to have ready for an interview

- This README's before/after RAG screenshot, or re-run it live: pick any
  complaint/question comment, run with RAG off then on, click "Show
  before/after RAG."
- The guardrail-override screenshot: run the agent on comment `c07` ("This
  gave my kid a rash...") — the model proposes a reply, the guardrail
  forces escalation, and both are shown.
- `npm run eval` output — 95% action-accuracy, plus the one diagnosed
  failure case and what it implies about keyword-only guardrails.
- The MCP transport toggle (in live mode) — same tool trace, different
  transport, demonstrating the tools are portable off this app.

## Talking points

- **Agent loop:** "The model decides between drafting a reply, looking up
  policy, or escalating — not a fixed if/else, the model reasons about
  which action fits, and I log the reasoning alongside every tool call."
- **RAG:** "I built the simplest retrieval that works — TF-IDF cosine
  similarity, no vector DB — specifically so I could show the model citing
  real brand-doc text instead of guessing, and I kept the failure modes of
  that simple approach visible instead of hiding them."
- **MCP:** "I wrapped the same three tools as an actual MCP server and
  connected to it as a client, so a second surface — say a Zendesk-triggered
  version of this agent — could reuse the tool server without rebuilding the
  tools."
- **Guardrails:** "Low-risk replies go out autonomously; anything
  brand-sensitive routes to human review before it posts, regardless of how
  confident the model is — that threshold is a policy decision, not a
  technical one, and it's the kind of tradeoff I'd want to own as the PM."
- **Evals:** "I measured the agent at 95% action-accuracy; the one failure
  was a child-safety-adjacent question with no explicit medical keyword,
  which told me a keyword-only guardrail needs either a broader pattern set
  or a cheap classifier pass in front of the main call."

## Deploying

Deploy to Vercel as a standard Next.js app; set `ANTHROPIC_API_KEY` as an
environment variable there to run live. The MCP server (`mcp-server/`) is
spawned as a local child process by `lib/mcp-client.ts`, so on Vercel that
requires `npm run mcp:build` to run at build time (already covered if you
add it to your build command) — note that in a serverless environment each
invocation may spawn a fresh MCP server process rather than reusing one
long-lived connection, which is fine for this demo but worth knowing if you
scale it up.
