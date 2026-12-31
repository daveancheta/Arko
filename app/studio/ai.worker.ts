import {
  CreateMLCEngine,
  hasModelInCache,
  deleteModelAllInfoInCache,
  type MLCEngineInterface,
} from "@mlc-ai/web-llm";
import {
  instruction,
  schema,
  modelId,
  models,
  readEdits,
  tiers,
  type AIReply,
  type AIRequest,
  type Tier,
} from "./ai-models.ts";

let engine: MLCEngineInterface | undefined;
let loaded: Tier | undefined;
let half = false;
const send = (reply: AIReply) => self.postMessage(reply);

// Keep track of incomplete downloads so they can be resumed or removed.
// Always check the actual weight shards before calling a model installed.
const marks = "arko-ai-downloads";
const key = (id: string) =>
  new URL("/ai-download/" + id, self.location.origin).href;
async function status() {
  const store = await caches.open(marks);
  const cached: Tier[] = [],
    partial: Tier[] = [];
  for (const tier of tiers) {
    const id = modelId(tier, half);
    if (await hasModelInCache(id)) cached.push(tier);
    else if (await store.match(key(id))) partial.push(tier);
  }
  send({ type: "available", cached, partial, half });
}

async function run(data: AIRequest) {
  if (data.action === "check") {
    if (!self.isSecureContext)
      return send({
        type: "error",
        blocked: true,
        message: "Open Arko over HTTPS or localhost to use on-device AI.",
      });
    const adapter = await navigator.gpu?.requestAdapter({
      powerPreference: "high-performance",
    });
    if (!adapter)
      return send({
        type: "error",
        blocked: true,
        message:
          "WebGPU is unavailable. Try an updated browser with hardware acceleration enabled, or use the manual editor.",
      });
    half = adapter.features.has("shader-f16");
    return status();
  }
  const { tier } = data;
  const id = modelId(tier, half);
  if (engine && (loaded !== tier || data.action === "remove")) {
    await engine.unload();
    engine = undefined;
    loaded = undefined;
  }
  const store = await caches.open(marks);
  if (data.action === "remove") {
    await deleteModelAllInfoInCache(id);
    await store.delete(key(id));
    return status();
  }
  if (!engine) {
    const cached = await hasModelInCache(id);
    if (!cached && data.action !== "download") {
      await status();
      return send({
        type: "error",
        message:
          "The browser cleared this model. Download it again to continue.",
      });
    }
    if (!cached) {
      const estimate = await navigator.storage?.estimate();
      if (
        !(await store.match(key(id))) &&
        estimate?.quota &&
        estimate.quota - (estimate.usage ?? 0) < models[tier].bytes
      )
        return send({
          type: "error",
          message:
            "There isn’t enough browser storage. Free some space or choose a smaller model.",
        });
      await store.put(key(id), new Response("started"));
    }
    engine = await CreateMLCEngine(id, {
      initProgressCallback: ({ progress }) =>
        send({
          type: "progress",
          percent: Math.min(100, Math.max(0, Math.round(progress * 100))),
        }),
    });
    loaded = tier;
  }
  if (data.action !== "generate") return status();
  send({ type: "thinking" });
  const answer = await engine.chat.completions.create({
    messages: [
      { role: "system", content: instruction },
      {
        role: "user",
        content: JSON.stringify({
          floor: JSON.parse(data.floor),
          request: data.prompt,
        }),
      },
    ],
    temperature: 0,
    max_tokens: 900,
    extra_body: { enable_thinking: false },
    response_format: { type: "json_object", schema: JSON.stringify(schema) },
  });
  const content = answer.choices[0]?.message.content;
  if (typeof content !== "string") throw new Error("No proposal");
  send({ type: "proposal", edits: readEdits(content) });
}

self.onmessage = ({ data }: MessageEvent<AIRequest>) => {
  run(data).catch(async (error) => {
    const message = String(error);
    const blocked = data.action === "check";
    if (!blocked && data.action !== "generate") await status().catch(() => {});
    send({
      type: "error",
      blocked,
      message:
        /quota|storage|cache.*denied/i.test(message) || blocked
          ? "Allow browser storage and WebGPU, then reopen AI edit."
          : /device lost|memory|gpu|buffer size/i.test(message)
            ? "The graphics device could not load the model. Close other tabs or try Standard."
            : data.action === "remove"
              ? "Couldn’t clear the download. Retry or clear this site’s browser data."
              : data.action === "download"
                ? "Download interrupted. Check your connection and storage, then retry."
                : "Couldn’t generate an edit. Try a shorter request or reopen AI edit.",
    });
  });
};
