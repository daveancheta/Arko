import { useEffect, useState } from "react";
import type { Word } from "./survey";
import type { Rect } from "./plan";

export function useLabels(
  image: HTMLCanvasElement,
  crop: Rect,
  enabled: boolean,
) {
  const [result, set] = useState<{
    image: HTMLCanvasElement;
    crop: Rect;
    words: Word[];
    error?: boolean;
  }>();
  useEffect(() => {
    if (!enabled) return;
    let stopped = false,
      worker: import("tesseract.js").Worker | undefined;
    async function run() {
      const { createWorker, PSM } = await import("tesseract.js");
      if (stopped) return;
      const root = location.origin + "/ocr";
      worker = await createWorker("eng", 1, {
        workerPath: root + "/worker.js",
        corePath: root + "/core.js",
        langPath: root,
        workerBlobURL: false,
      });
      if (stopped) return;
      const [x, y, a, b] = crop;
      const canvas = document.createElement("canvas"),
        width = image.width * a,
        height = image.height * b;
      const scale = 1800 / Math.max(width, height);
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext("2d")!;
      ctx.filter = "grayscale(1) contrast(160%)";
      ctx.drawImage(
        image,
        x * image.width,
        y * image.height,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      // Remove connected linework taller than a label so walls cannot merge
      // several room names into a single OCR block.
      const { width: w, height: h } = canvas,
        frame = ctx.getImageData(0, 0, w, h),
        pixels = frame.data;
      const ink = new Uint8Array(w * h),
        queue = new Int32Array(w * h);
      for (let i = 0; i < ink.length; i++) ink[i] = Number(pixels[i * 4] < 146);
      for (let i = 0; i < ink.length; i++) {
        if (!ink[i]) continue;
        let n = 1,
          l = w,
          r = 0,
          t = h,
          b = 0;
        queue[0] = i;
        ink[i] = 0;
        for (let k = 0; k < n; k++) {
          const j = queue[k],
            x = j % w,
            y = Math.floor(j / w);
          l = Math.min(l, x);
          r = Math.max(r, x);
          t = Math.min(t, y);
          b = Math.max(b, y);
          for (const v of [j - 1, j + 1, j - w, j + w])
            if (ink[v] && Math.abs((v % w) - x) <= 1) {
              queue[n++] = v;
              ink[v] = 0;
            }
        }
        if (b - t > 72 || r - l > 130 || n < 5)
          for (let k = 0; k < n; k++)
            pixels.fill(255, queue[k] * 4, queue[k] * 4 + 3);
      }
      ctx.putImageData(frame, 0, 0);
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        user_defined_dpi: "240",
      });
      if (stopped) return;
      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      const words: Word[] = [];
      for (const block of data.blocks ?? [])
        for (const p of block.paragraphs)
          for (const l of p.lines)
            for (const word of l.words) {
              const { x0, y0, x1, y1 } = word.bbox;
              if (word.confidence >= 35)
                words.push({
                  text: word.text,
                  confidence: word.confidence,
                  x: (x0 + x1) / 2 / canvas.width,
                  y: (y0 + y1) / 2 / canvas.height,
                });
            }
      if (!stopped) set({ image, crop, words });
    }
    const timer = setTimeout(() => {
      run()
        .catch(() => {
          if (!stopped) set({ image, crop, words: [], error: true });
        })
        .finally(() => worker?.terminate());
    }, 150);
    return () => {
      stopped = true;
      clearTimeout(timer);
      // recognize() asynchronously encodes the canvas before posting to
      // the worker. Only release it in finally, after that job settles.
    };
  }, [image, crop, enabled]);
  return result?.image === image && result.crop === crop ? result : undefined;
}
