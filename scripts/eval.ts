import fs from "fs";
import path from "path";
import { runAgent, isLiveModeAvailable } from "../lib/agent";
import type { EvalCase, EvalResult, MockComment } from "../lib/types";

async function main() {
  const evalSetPath = path.join(process.cwd(), "data", "eval-set.json");
  const evalSet: EvalCase[] = JSON.parse(fs.readFileSync(evalSetPath, "utf-8"));

  const mode = isLiveModeAvailable() ? "live (real Claude API)" : "mock (deterministic heuristic — no ANTHROPIC_API_KEY set)";
  console.log(`Running eval set of ${evalSet.length} cases in ${mode} mode, RAG enabled.\n`);

  const results: EvalResult[] = [];

  for (const evalCase of evalSet) {
    const comment: MockComment = {
      id: evalCase.id,
      platform: "instagram",
      type: "comment",
      author: "@eval-user",
      text: evalCase.text,
      timestamp: new Date().toISOString(),
    };

    const decision = await runAgent(comment, { ragEnabled: true, transport: "local" });
    const correct = decision.finalAction === evalCase.expectedAction;

    results.push({
      id: evalCase.id,
      text: evalCase.text,
      expectedAction: evalCase.expectedAction,
      actualAction: decision.finalAction,
      correct,
      guardrailOverride: decision.guardrailOverride,
    });

    const mark = correct ? "✓" : "✗";
    console.log(
      `${mark} [${evalCase.id}] expected=${evalCase.expectedAction} actual=${decision.finalAction}${
        decision.guardrailOverride ? " (guardrail override)" : ""
      } — "${evalCase.text.slice(0, 60)}${evalCase.text.length > 60 ? "…" : ""}"`,
    );
  }

  const correctCount = results.filter((r) => r.correct).length;
  const accuracy = (correctCount / results.length) * 100;

  console.log(`\nAction-accuracy: ${correctCount}/${results.length} (${accuracy.toFixed(1)}%)\n`);

  const failures = results.filter((r) => !r.correct);
  if (failures.length > 0) {
    console.log("Failure breakdown:");
    for (const f of failures) {
      console.log(`  [${f.id}] expected "${f.expectedAction}", got "${f.actualAction}" — "${f.text}"`);
    }
    console.log();
  }

  const breakdown: Record<string, { total: number; correct: number }> = {};
  for (const r of results) {
    breakdown[r.expectedAction] ??= { total: 0, correct: 0 };
    breakdown[r.expectedAction].total += 1;
    if (r.correct) breakdown[r.expectedAction].correct += 1;
  }
  console.log("Accuracy by expected action:");
  for (const [action, stats] of Object.entries(breakdown)) {
    console.log(`  ${action}: ${stats.correct}/${stats.total} (${((stats.correct / stats.total) * 100).toFixed(0)}%)`);
  }

  const outPath = path.join(process.cwd(), "eval-results.json");
  fs.writeFileSync(
    outPath,
    JSON.stringify({ mode, accuracy, correctCount, total: results.length, results }, null, 2),
  );
  console.log(`\nFull results written to ${path.relative(process.cwd(), outPath)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
