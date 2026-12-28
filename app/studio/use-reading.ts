import { useEffect, useEffectEvent, useState } from "react";
import type { Reading, ReadRequest } from "./analysis";

type Status = {
  request: ReadRequest;
  reading?: Reading;
  progress?: string;
  failed?: boolean;
};

export function useReading(
  request: ReadRequest,
  review: (reading: Reading) => boolean,
) {
  const accept = useEffectEvent(review);
  const [status, setStatus] = useState<Status>();
  useEffect(() => {
    let active = true;
    let worker: Worker | undefined;
    const { image, metres, options } = request;
    function finish(reading: Reading) {
      if (!active) return;
      worker?.terminate();
      if (!accept(reading)) return;
      setStatus({
        request,
        reading: { ...reading, plan: { ...reading.plan, source: image } },
      });
    }
    function progress(message: string) {
      if (active) setStatus({ request, progress: message });
    }
    async function fallback() {
      worker?.terminate();
      // Restricted browsers can disallow workers. Keep the same local reader
      // and preserve the original sheet if both approaches fail.
      try {
        const { analyze } = await import("./analysis");
        if (active) finish(analyze(image, metres, options));
      } catch {
        if (active) setStatus({ request, failed: true });
      }
    }
    function run() {
      try {
        worker = new Worker(new URL("./reader.worker.ts", import.meta.url), {
          type: "module",
        });
        worker.onmessage = ({
          data,
        }: MessageEvent<{ progress: string } | { reading: Reading }>) => {
          if ("reading" in data) finish(data.reading);
          else progress(data.progress);
        };
        worker.onerror = (event) => {
          event.preventDefault();
          void fallback();
        };
        worker.onmessageerror = fallback;
        worker.postMessage(request);
      } catch {
        void fallback();
      }
    }
    // Coalesce slider input. A new request immediately invalidates both the
    // in-flight task and its preview so Import can never commit stale geometry.
    const timer = setTimeout(run, options.automatic ? 0 : 70);
    return () => {
      active = false;
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [request]);
  return status?.request === request
    ? status
    : { request, progress: "Analyzing floor plan" };
}
