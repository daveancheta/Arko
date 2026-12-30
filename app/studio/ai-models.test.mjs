import assert from "node:assert/strict";
import { test } from "node:test";
import { prebuiltAppConfig } from "@mlc-ai/web-llm";
import { modelId, readEdits, tiers } from "./ai-models.ts";
import { propose } from "./plan-edits.ts";
import { example } from "./plan.ts";
import { furnished } from "./objects.ts";

test("each download tier resolves to supported WebLLM models with and without shader-f16", () => {
  for (const half of [true, false]) {
    for (const tier of tiers) {
      const id = modelId(tier, half);
      const spec = prebuiltAppConfig.model_list.find((m) => m.model_id === id);
      assert.ok(spec, id);
      assert.match(spec.model, /^https:/);
      assert.match(spec.model_lib, /^https:.*\.wasm$/);
      assert.ok(spec.overrides.context_window_size >= 4096);
    }
  }
});

test("Qwen output reaches the existing preview validator without modifying the original floor", () => {
  const input = {
    plan: furnished(example()),
    width: 12,
    height: 3.05,
    multiple: false,
  };
  const edits = readEdits(
    '<think>\n\n</think>\n\n{"edits":[{"action":"convert","room":1,"purpose":"Office"}]}',
  );
  const original = structuredClone(input.plan);
  const { plan } = propose(input, edits);
  assert.ok(plan.items.some((o) => o.kind === "Desk"));
  assert.deepEqual(input.plan, original);
  assert.throws(() => readEdits('{"edits":['));
  assert.throws(() => readEdits('{"edits":"invalid"}'));
  assert.throws(() => readEdits(JSON.stringify({ edits: Array(9).fill({}) })));
});
