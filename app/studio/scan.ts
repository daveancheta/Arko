// Grayscale, polarity and shading correction share a 640px working image.
// The full colour reference is never filtered or overwritten.
function gray({ width, height, data }: ImageData) {
  const values = new Uint8Array(width * height);
  for (let i = 0; i < values.length; i++) {
    const j = 4 * i;
    const luma = (data[j] + 2 * data[j + 1] + data[j + 2]) / 4;
    values[i] = Math.round(255 - ((255 - luma) * data[j + 3]) / 255);
  }
  return values;
}

function percentile(hist: Uint32Array, total: number, fraction: number) {
  let remaining = total * fraction;
  for (let i = 0; i < 256; i++) if ((remaining -= hist[i]) <= 0) return i;
  return 255;
}

function darkPaper(values: Uint8Array, w: number, h: number) {
  // White margins on exported CAD sheets can be much wider than the drawing.
  const hist = new Uint32Array(256);
  let count = 0;
  for (let y = Math.floor(h * 0.16); y < h * 0.84; y++)
    for (let x = Math.floor(w * 0.16); x < w * 0.84; x++) {
      hist[values[y * w + x]]++;
      count++;
    }
  const mid = percentile(hist, count, 0.5);
  const bright = percentile(hist, count, 0.99),
    dark = percentile(hist, count, 0.01);
  return mid < 124 && bright - mid > Math.max(12, (mid - dark) * 0.65);
}

// Interpolate paper brightness between tile centres. A high percentile ignores
// both dark strokes and occasional bright specks, unlike a local maximum.
function compensate(values: Uint8Array, w: number, h: number) {
  const nx = Math.ceil(w / 36),
    ny = Math.ceil(h / 36);
  const tiles = new Float32Array(nx * ny),
    hist = new Uint32Array(256);
  for (let ty = 0; ty < ny; ty++)
    for (let tx = 0; tx < nx; tx++) {
      hist.fill(0);
      const left = Math.floor((tx * w) / nx),
        right = Math.floor(((tx + 1) * w) / nx);
      const top = Math.floor((ty * h) / ny),
        bottom = Math.floor(((ty + 1) * h) / ny);
      for (let y = top; y < bottom; y++)
        for (let x = left; x < right; x++) hist[values[y * w + x]]++;
      tiles[ty * nx + tx] = percentile(
        hist,
        (right - left) * (bottom - top),
        0.89,
      );
    }
  // Don't let a tile completely covered by a heavy wall become the paper.
  const bg = tiles.slice();
  for (let i = 0; i < bg.length; i++) {
    const x = i % nx;
    const adjacent = Math.max(
      i >= nx ? tiles[i - nx] : 0,
      tiles[i + nx] || 0,
      x ? tiles[i - 1] : 0,
      x < nx - 1 ? tiles[i + 1] : 0,
    );
    bg[i] = Math.max(bg[i], adjacent - 24);
  }
  const contrast = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = Math.min(ny - 1, Math.max(0, ((y + 0.5) * ny) / h - 0.5));
    const y0 = Math.floor(v),
      y1 = Math.min(ny - 1, y0 + 1),
      dy = v - y0;
    for (let x = 0; x < w; x++) {
      const u = Math.min(nx - 1, Math.max(0, ((x + 0.5) * nx) / w - 0.5));
      const x0 = Math.floor(u),
        x1 = Math.min(nx - 1, x0 + 1),
        dx = u - x0;
      const top = bg[y0 * nx + x0] * (1 - dx) + bg[y0 * nx + x1] * dx;
      const base = bg[y1 * nx + x0] * (1 - dx) + bg[y1 * nx + x1] * dx;
      const paper = top * (1 - dy) + base * dy;
      const i = y * w + x;
      contrast[i] = Math.round(
        (Math.max(0, paper - values[i]) * 255) / Math.max(130, paper),
      );
    }
  }
  return contrast;
}

export function tones(image: ImageData, autoInvert = false) {
  const { width: w, height: h } = image;
  const values = gray(image);
  const inverted = autoInvert && darkPaper(values, w, h);
  if (inverted)
    for (let i = 0; i < values.length; i++) values[i] = 255 - values[i];
  const contrast = compensate(values, w, h);
  const hist = new Uint32Array(256);
  for (const v of contrast) hist[v]++;
  // Use several cutoffs above the paper's noise floor so a dark title block
  // cannot set the minimum contrast for all the walls.
  const q = (f: number) => percentile(hist, contrast.length, f);
  const paper = q(0.5),
    peak = q(0.995);
  const floor = Math.max(
    9,
    Math.min(65, paper + Math.max(6, 2 * (q(0.7) - paper))),
  );
  const cut = (s: number) =>
    Math.max(floor, Math.round(paper + s * (peak - paper)));
  const normal = cut(0.44);
  const levels = Array.from(
    new Set([
      normal,
      cut(0.7),
      cut(0.2),
      Math.max(floor, Math.min(27, cut(0.1))),
    ]),
  );
  return { inverted, contrast, levels };
}

export function inspectPaper(image: ImageData) {
  const { inverted, contrast, levels } = tones(image, true);
  const tilt = alignment(image.width, image.height, contrast, levels[0]);
  return { inverted, tilt };
}

// Long straight edges produce peaks in the row and column histograms when
// aligned. Score their projections rather than resampling the page at each angle.
export function estimateTilt(image: ImageData, threshold: number) {
  const { width: w, height: h } = image;
  const contrast = gray(image).map((v) => 255 - v);
  return alignment(w, h, contrast, 256 - threshold);
}

function alignment(w: number, h: number, contrast: Uint8Array, cutoff: number) {
  const edges: number[] = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (
        contrast[i] >= cutoff &&
        (contrast[i - 1] < cutoff ||
          contrast[i + 1] < cutoff ||
          contrast[i - w] < cutoff ||
          contrast[i + w] < cutoff)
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
