export type Rect = [number, number, number, number];
export type Plan = {
  w: number;
  h: number;
  pixels: Uint8Array;
  floor?: Uint8Array;
  // Fractional grid coordinates are authoritative after the first edit.
  // Keep the masks above for image analysis, room fills and navigation.
  walls?: Rect[];
  slabs?: Rect[];
  // Ground-floor finishes in plan coordinates. An empty list is a lawn.
  yard?: import("./yard").Patch[];
  survey?: import("./survey").Survey;
  source?: ImageData;
  items?: import("./objects").Item[];
};

export function paint(plan: Plan, [x, y, width, height]: Rect, erase = false) {
  const { w, h, pixels } = plan;
  if (x >= w || x + width <= 0 || width <= 0 || height <= 0) return;
  for (let j = Math.max(0, y); j < Math.min(h, y + height); j++) {
    pixels.fill(
      erase ? 0 : 1,
      j * w + Math.max(0, x),
      j * w + Math.min(w, x + width),
    );
  }
}

export function example(): Plan {
  const plan = { w: 400, h: 300, pixels: new Uint8Array(120000) };
  const walls: Rect[] = [
    [0, 0, 400, 7],
    [0, 0, 7, 300],
    [393, 0, 7, 300],
    [0, 293, 263, 7],
    [299, 293, 101, 7],
    [145, 0, 6, 91],
    [145, 122, 6, 63],
    [0, 179, 151, 6],
    [145, 185, 6, 6],
    [244, 161, 6, 59],
    [244, 161, 156, 6],
    [244, 252, 6, 48],
    [145, 223, 6, 77],
  ];
  walls.forEach((r) => paint(plan, r));
  return plan;
}

// Keep long runs with a dark neighbour across their thickness to suppress text and dimension lines.
export function detect(
  source: ImageData,
  threshold: number,
  thickness = 2,
): Plan {
  const { width: w, height: h, data } = source;
  const pixels = new Uint8Array(w * h);
  const dark = pixels.map((_, i) =>
    Number(
      (data[4 * i] + 2 * data[4 * i + 1] + data[4 * i + 2]) / 4 < threshold,
    ),
  );
  // Cross-section span lets a user reject hairline furniture and dimension marks.
  function scan(rows: number, cols: number, stride: number, step: number) {
    const valid = new Uint8Array(w * h);
    for (let x = 0; x < cols; x++) {
      let start = 0;
      for (let y = 0; y <= rows; y++) {
        if (y < rows && dark[y * stride + x * step]) continue;
        if (y - start >= thickness) {
          for (let j = start; j < y; j++) valid[j * stride + x * step] = 1;
        }
        start = y + 1;
      }
    }
    for (let y = 0; y < rows; y++) {
      let start = 0;
      for (let x = 0; x <= cols; x++) {
        const i = y * stride + x * step;
        if (x < cols && valid[i]) continue;
        if (x - start >= Math.max(8, Math.max(w, h) * 0.035)) {
          for (let k = start; k < x; k++) pixels[y * stride + k * step] = 1;
        }
        start = x + 1;
      }
    }
  }
  scan(h, w, w, 1);
  scan(w, h, 1, w);
  return { w, h, pixels, source };
}

// Common printed plans draw each wall face as a separate line. Join only
// close parallel runs, using the drawing scale to preserve actual openings.
export function joinFaces(plan: Plan, width: number) {
  const { w, h, pixels } = plan;
  const output = pixels.slice();
  const limit = Math.floor((0.3 * w) / width);
  if (limit < 1) return plan;
  function fill(rows: number, cols: number, step: number, stride: number) {
    for (let row = 0; row < rows; row++) {
      let last = -1;
      for (let j = 0; j < cols; j++) {
        const pos = row * stride + j * step;
        if (!pixels[pos]) continue;
        const gap = j - last - 1;
        if (last >= 0 && gap >= 1 && gap <= limit) {
          const perpendicular = (idx: number) => {
            const d = Math.min(4, Math.floor(rows / 4));
            return (
              (row >= d && pixels[idx - stride * d]) ||
              (row + d < rows && pixels[idx + stride * d])
            );
          };
          if (perpendicular(pos) && perpendicular(pos - (gap + 1) * step)) {
            for (let k = 1; k <= gap; k++) output[pos - k * step] = 1;
          }
        }
        last = j;
      }
    }
  }
  fill(h, w, 1, w);
  fill(w, h, w, 1);
  return { ...plan, pixels: output };
}

// Coalesce identical spans on consecutive rows into one solid.
export function solids({ w, h, pixels }: Plan) {
  const result: Rect[] = [];
  let previous = new Map<number, Rect>();
  for (let y = 0; y < h; y++) {
    const current = new Map<number, Rect>();
    for (let x = 0; x < w;) {
      if (!pixels[y * w + x]) {
        x++;
        continue;
      }
      const left = x;
      while (x < w && pixels[y * w + x]) x++;
      const prior = previous.get(left);
      if (prior && prior[2] === x - left) {
        prior[3]++;
        current.set(left, prior);
      } else {
        const box: Rect = [left, y, x - left, 1];
        result.push(box);
        current.set(left, box);
      }
    }
    previous = current;
  }
  return result;
}
