import type { Plan, Rect } from "./plan";

// Seal short breaks along wall axes before filling the outside, so doorways do not
// expose the entire house to the flood. This mask never changes the user's walls.
export function footprint(plan: Plan, metres: number) {
  const { w, h, pixels } = plan;
  const unit = metres / w;
  const mask = pixels.slice();
  function close(rows: number, cols: number, step: number, stride: number) {
    for (let r = 0; r < rows; r++) {
      let prev = -1;
      const run = Math.max(3, Math.round(0.28 / unit));
      function beam(c: number, direction: number) {
        for (let k = 1; k < run; k++) {
          const x = c + direction * k;
          if (x < 0 || x >= cols || !pixels[r * stride + x * step])
            return false;
        }
        return true;
      }
      for (let c = 0; c < cols; c++) {
        const i = r * stride + c * step;
        if (!pixels[i]) continue;
        if (
          prev >= 0 &&
          c - prev > 1 &&
          (c - prev - 1) * unit <= 2.6 &&
          (c - prev < 4 || (beam(prev, -1) && beam(c, 1)))
        ) {
          for (let k = prev + 1; k < c; k++) mask[r * stride + k * step] = 1;
        }
        prev = c;
      }
    }
  }
  close(h, w, 1, w);
  close(w, h, w, 1);
  const barriers = mask.slice();
  const queue = new Int32Array(w * h);
  let total = 0;
  function visit(i: number) {
    if (!mask[i]) {
      mask[i] = 2;
      queue[total++] = i;
    }
  }
  for (let j = 0; j < w; j++) {
    visit(j);
    visit((h - 1) * w + j);
  }
  for (let j = 0; j < h; j++) {
    visit(j * w);
    visit(j * w + w - 1);
  }
  for (let k = 0; k < total; k++) {
    const n = queue[k];
    if (n >= w) visit(n - w);
    if (n + w < w * h) visit(n + w);
    if (n % w > 0) visit(n - 1);
    if (n % w < w - 1) visit(n + 1);
  }
  let left = w,
    right = -1,
    top = h,
    bottom = -1,
    interior = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!pixels[i] && mask[i] === 0) interior++;
    mask[i] = Number(mask[i] !== 2);
    if (!pixels[i]) continue;
    const x = i % w,
      y = Math.floor(i / w);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  // A drawing with no closed perimeter needs a usable rectangular work surface.
  // Empty land around the building shouldn't change whether a room is closed.
  const closed = interior > (right - left + 1) * (bottom - top + 1) * 0.23;
  if (plan.floor) {
    left = w;
    top = h;
    right = bottom = -1;
    total = 0;
    for (let i = 0; i < mask.length; i++) {
      mask[i] = Number(!!(plan.floor[i] || pixels[i]));
      if (!mask[i]) {
        total++;
        continue;
      }
      const x = i % w,
        y = Math.floor(i / w);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (right < 0) {
      left = top = 0;
      right = w - 1;
      bottom = h - 1;
    }
  } else if (!closed) {
    left = top = 0;
    right = w - 1;
    bottom = h - 1;
    mask.fill(1);
  }
  const rect: Rect = [left, top, right - left + 1, bottom - top + 1];
  return {
    mask,
    barriers,
    closed,
    rect,
    coverage: (w * h - total) / (rect[2] * rect[3]),
  };
}

export type Position = { x: number; y: number };

// Find a useful starting viewpoint even when the drawing includes margins or a wall down its centre.
export function walkStart(
  plan: Plan,
  inside: Uint8Array,
  metres: number,
  obstacles: Rect[],
  near?: Position,
) {
  const { w, h, pixels } = plan;
  const grid = new Uint16Array(w * h);
  for (let i = 0; i < grid.length; i++)
    if (inside[i] && !pixels[i]) grid[i] = 65535;
  for (const [x, y, width, height] of obstacles) {
    for (let j = Math.max(y, 0); j < Math.min(h, y + height); j++) {
      if (x < w && x + width > 0)
        grid.fill(0, j * w + Math.max(0, x), j * w + Math.min(w, x + width));
    }
  }
  // Two-pass city-block distance transform.
  for (let i = 0; i < grid.length; i++) {
    grid[i] = Math.min(
      grid[i],
      i % w ? grid[i - 1] + 1 : 1,
      i >= w ? grid[i - w] + 1 : 1,
    );
  }
  let best = -Infinity,
    point = { x: w / 2, y: h / 2 };
  for (let i = grid.length - 1; i >= 0; i--) {
    grid[i] = Math.min(
      grid[i],
      i % w < w - 1 ? grid[i + 1] + 1 : 1,
      i + w < grid.length ? grid[i + w] + 1 : 1,
    );
    if (!grid[i]) continue;
    const x = i % w,
      y = Math.floor(i / w);
    const distance = Math.hypot(
      x - (near?.x ?? w * 0.56),
      y - (near?.y ?? h * 0.77),
    );
    const score = near
      ? Math.min(grid[i], (0.2 * w) / metres) - distance
      : Math.min(grid[i], w / metres) - 0.24 * distance;
    if (score > best) {
      best = score;
      point = { x, y };
    }
  }
  return point;
}
