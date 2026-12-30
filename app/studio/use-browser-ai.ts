import { useEffect, useRef, useState } from "react";
import { models, type Tier, type AIReply, type AIRequest } from "./ai-models";

type Device = Extract<AIReply, { type: "available" }>;
const preference = "arko-ai-model";
export function useBrowserAI() {
  const worker = useRef<Worker | null>(null);
  const [tier, select] = useState<Tier>("standard");
  const [device, setDevice] = useState<Device>();
  const [task, setTask] = useState<
    AIRequest["action"] | "thinking" | "blocked"
  >("check");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [session, restart] = useState(0);
  const callback = useRef<((edits: unknown) => void) | null>(null);
  useEffect(() => {
    let initial = true;
    let current: Worker;
    function fail() {
      setTask("blocked");
      setError(
        "The AI worker couldn’t start. Reload the studio and try again.",
      );
    }
    try {
      current = new Worker(new URL("./ai.worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      queueMicrotask(fail);
      return;
    }
    worker.current = current;
    current.onerror = fail;
    current.onmessage = ({ data }: MessageEvent<AIReply>) => {
      if (worker.current !== current) return;
      switch (data.type) {
        case "progress":
          setProgress(data.percent);
          return;
        case "thinking":
          setTask("thinking");
          return;
        case "available":
          setDevice(data);
          if (session === 0 && initial) {
            try {
              const saved = localStorage.getItem(preference);
              if (saved === "advanced" || saved === "standard") select(saved);
              else if (data.cached.length) select(data.cached[0]);
            } catch {
              /* Private windows may block preferences. */
            }
          }
          initial = false;
          break;
        case "proposal":
          callback.current?.(data.edits);
          break;
        case "error":
          setError(data.message);
          if (data.blocked) {
            setTask("blocked");
            return;
          }
      }
      setTask("check");
    };
    current.postMessage({ action: "check" });
    return () => {
      worker.current = null;
      current.terminate();
    };
  }, [session]);
  const cached = device?.cached.includes(tier);
  const partial = device?.partial.includes(tier);
  const busy = task !== "check" && task !== "blocked";
  function start(request: AIRequest, done?: (edits: unknown) => void) {
    if (!worker.current || busy || !device || task === "blocked") return;
    setProgress(0);
    setError("");
    setTask(request.action);
    callback.current = done ?? null;
    worker.current.postMessage(request);
  }
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    callback.current = null;
    setDevice(undefined);
    setTask("check");
    setProgress(0);
    setError("");
    restart((s) => s + 1);
  }
  function choose(next: Tier) {
    select(next);
    setError("");
    try {
      localStorage.setItem(preference, next);
    } catch {
      /* Preference is optional. */
    }
  }
  return {
    tier,
    choose,
    model: models[tier],
    task,
    device,
    busy,
    cached,
    partial,
    progress,
    start,
    stop,
    error,
    setError,
  };
}
