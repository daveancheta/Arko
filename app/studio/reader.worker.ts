import { analyze, type ReadRequest } from "./analysis";

self.onmessage = ({ data }: MessageEvent<ReadRequest>) => {
  const { image, metres, options } = data;
  const reading = analyze(image, metres, options, (progress) =>
    self.postMessage({ progress }),
  );
  // The original pixels stay with the dialog. Only send the result back.
  delete reading.plan.source;
  self.postMessage({ reading });
};
