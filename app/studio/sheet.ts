import type { Rect } from "./plan";

export type Adjustments = {
  page: number;
  rotation: number;
  tilt: number;
  crop: Rect;
  inverted: boolean;
  threshold: number;
  thickness: number;
  objects: boolean;
  join: boolean;
};
export type Original = { file: File; adjust: Adjustments };
export const defaults: Adjustments = {
  page: 1,
  rotation: 0,
  tilt: 0,
  crop: [0, 0, 1, 1],
  inverted: false,
  threshold: 150,
  thickness: 2,
  objects: true,
  join: false,
};
export type Sheet = { image: HTMLCanvasElement; pages: number };
function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  return ctx;
}

export async function readSheet(file: File, page: number): Promise<Sheet> {
  if (file.size > 25_000_000) throw Error("Choose a file under 25 MB.");
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const pdf = await import("pdfjs-dist");
    pdf.GlobalWorkerOptions.workerSrc = "/plan-worker?v=" + pdf.version;
    const task = pdf.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      disableWorkerRendering: true,
      maxImageSize: 32000000,
    });
    try {
      const doc = await task.promise;
      const sheet = await doc.getPage(page);
      const original = sheet.getViewport({ scale: 1 });
      const view = sheet.getViewport({
        scale: 2300 / Math.max(original.width, original.height),
      });
      const ctx = canvas(view.width, view.height);
      await sheet.render({ canvas: ctx.canvas, viewport: view }).promise;
      return { image: ctx.canvas, pages: doc.numPages };
    } catch {
      throw Error(
        "Couldn’t read this PDF. Try an unlocked PDF or a PNG of the plan.",
      );
    } finally {
      await task.destroy();
    }
  }
  if (
    !/^(image\/(jpeg|png|webp))$/.test(file.type) &&
    !/\.(png|jpe?g|webp)$/i.test(file.name)
  )
    throw Error("Use a PNG, JPEG, WebP or PDF floor plan.");
  const image = await createImageBitmap(file).catch(() => {
    throw Error("Couldn’t decode the image. Try a different PNG or JPEG.");
  });
  try {
    const scale = Math.min(1, 2300 / Math.max(image.width, image.height));
    const ctx = canvas(image.width * scale, image.height * scale);
    ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return { image: ctx.canvas, pages: 1 };
  } finally {
    image.close();
  }
}

export function prepare(
  image: HTMLCanvasElement,
  rotation: number,
  tilt: number,
  inverted: boolean,
) {
  const angle = ((rotation * 90 + tilt) * Math.PI) / 180;
  const a = Math.abs(Math.cos(angle)),
    b = Math.abs(Math.sin(angle));
  const ctx = canvas(
    image.width * a + image.height * b,
    image.height * a + image.width * b,
  );
  ctx.translate(ctx.canvas.width / 2, ctx.canvas.height / 2);
  ctx.rotate(angle);
  if (inverted) ctx.filter = "invert(100%)";
  ctx.drawImage(image, -image.width / 2, -image.height / 2);
  return ctx.canvas;
}
export function extract(image: HTMLCanvasElement, [x, y, a, b]: Rect) {
  const width = image.width * a,
    height = image.height * b;
  const scale = 640 / Math.max(width, height);
  const ctx = canvas(width * scale, height * scale);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    x * image.width,
    y * image.height,
    width,
    height,
    0,
    0,
    ctx.canvas.width,
    ctx.canvas.height,
  );
  return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
}

export function trim(image: HTMLCanvasElement, threshold: number): Rect {
  const scale = 750 / Math.max(image.width, image.height);
  const ctx = canvas(image.width * scale, image.height * scale);
  const { width: w, height: h } = ctx.canvas;
  ctx.drawImage(image, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const cols = new Uint32Array(w),
    rows = new Uint32Array(h);
  for (let i = 0; i < w * h; i++)
    if (data[i * 4 + 1] < threshold) {
      cols[i % w]++;
      rows[Math.floor(i / w)]++;
    }
  function range(totals: Uint32Array, span: number) {
    const cutoff = Math.max(3, span * 0.04);
    const first = totals.findIndex((v) => v > cutoff);
    let end = totals.length;
    while (end > 0 && totals[end - 1] <= cutoff) end--;
    if (first < 0 || end - first < 20) return [0, 1];
    return [
      Math.max(0, first - 3) / totals.length,
      Math.min(totals.length, end + 3) / totals.length,
    ];
  }
  const [l, r] = range(cols, h),
    [t, b] = range(rows, w);
  return [l, t, r - l, b - t];
}

// Long straight edges produce peaks in the row and column histograms when
// aligned. Score their projections rather than resampling the page at each angle.
export function estimateTilt(
  { width: w, height: h, data }: ImageData,
  threshold: number,
) {
  const edges: number[] = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = 4 * (y * w + x) + 1;
      if (
        data[i] < threshold &&
        (data[i - 4] >= threshold ||
          data[i + 4] >= threshold ||
          data[i - 4 * w] >= threshold ||
          data[i + 4 * w] >= threshold)
      ) {
        edges.push(x - w * 0.5, y - h * 0.5);
      }
    }
  if (edges.length < Math.max(w, h)) return 0;
  const mid = w + h;
  const rows = new Float32Array(mid * 2 + 2),
    cols = rows.slice();
  const stride = 2 * Math.ceil(edges.length / 50000);
  function score(degrees: number) {
    const a = (degrees * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    rows.fill(0);
    cols.fill(0);
    for (let i = 0; i < edges.length; i += stride) {
      const u = edges[i] * c - edges[i + 1] * s + mid;
      const v = edges[i] * s + edges[i + 1] * c + mid;
      const col = Math.floor(u),
        row = Math.floor(v);
      cols[col] += 1 - (u - col);
      cols[col + 1] += u - col;
      rows[row] += 1 - (v - row);
      rows[row + 1] += v - row;
    }
    let total = 0;
    for (let i = 0; i < rows.length; i++) total += rows[i] ** 2 + cols[i] ** 2;
    return total;
  }
  const base = score(0);
  let best = 0,
    highest = base;
  function test(deg: number) {
    const value = score(deg);
    if (value > highest) {
      best = deg;
      highest = value;
    }
  }
  for (let i = -12; i <= 12; i += 0.5) test(i);
  const center = best;
  for (let i = -4; i <= 4; i++)
    test(Math.max(-12, Math.min(12, center + i * 0.1)));
  return highest > base * 1.025 ? Math.round(best * 10) / 10 : 0;
}
