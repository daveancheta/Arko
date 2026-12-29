import { solids, type Plan, type Rect } from "./plan.ts";
import { rasterize, rasterRect } from "./measured.ts";
import { footprint } from "./footprint.ts";

// Rectangles here use fractional drawing coordinates. Quantize only round-off
// at shared edges, never to a pixel or to the editor's snap increment.
const edge = (n: number) => Math.round(n * 1e7) / 1e7;

// Sample across the wall, including just outside the jambs so pre-cut
// openings in a scan have the same wall thickness as their neighbours.
export function fitOpening(
  walls: Rect[],
  x: number,
  z: number,
  length: number,
  vertical: boolean,
  unit: number,
) {
  const across = vertical ? x : z,
    along = vertical ? z : x;
  const a = vertical ? 1 : 0;
  function section(u: number) {
    const hits = walls
      .filter((r) => r[a] <= u && r[a] + r[a + 2] > u)
      .sort((l, r) => l[1 - a] - r[1 - a]);
    const spans: { lo: number; hi: number }[] = [];
    for (const r of hits) {
      const lo = r[1 - a],
        hi = lo + r[3 - a];
      const prev = spans.at(-1);
      if (prev && prev.hi + 1e-7 >= lo) prev.hi = Math.max(prev.hi, hi);
      else spans.push({ lo, hi });
    }
    return spans
      .filter(
        (s) =>
          (s.hi - s.lo) * unit <= 0.8 &&
          Math.abs((s.lo + s.hi) / 2 - across) * unit <= 0.4,
      )
      .sort(
        (p, q) =>
          Math.abs(p.lo + p.hi - 2 * across) -
          Math.abs(q.lo + q.hi - 2 * across),
      )[0];
  }
  const start = along - length / 2,
    end = along + length / 2;
  const left = section(start - 0.06 / unit),
    right = section(end + 0.06 / unit);
  const centre = section(along);
  const bridged =
    left &&
    right &&
    Math.abs(left.lo - right.lo) * unit < 0.025 &&
    Math.abs(left.hi - right.hi) * unit < 0.025;
  const band = bridged ? left : centre;
  if (!band) return;
  const { lo, hi } = band;
  function rect(from: number, to: number): Rect {
    return vertical
      ? [lo, from, hi - lo, to - from]
      : [from, lo, to - from, hi - lo];
  }
  const margin = bridged ? 0.06 / unit : 0;
  return {
    rect: rect(start, end),
    bridge: rect(start - margin, end + margin),
    center: (lo + hi) / 2,
    distance: Math.abs((lo + hi) / 2 - across),
    supported: !!bridged,
  };
}

export function autoSlab(plan: Plan, walls: Rect[], mask: Uint8Array): Rect[] {
  const filled = solids({ ...plan, pixels: mask });
  if (!walls.length) return filled;
  // The flood fill tells us which side is indoors. Match each exposed edge
  // back to its measured wall face instead of extruding the pixel staircase.
  const candidates = [0, 1].map((axis) => {
    const byCell = new Map<number, [number, number, number][]>();
    for (const r of walls) {
      const pixels = rasterRect(plan, r);
      for (const side of [0, 1]) {
        const v = r[axis] + side * r[axis + 2];
        const key = pixels[axis] + side * pixels[axis + 2];
        const values = byCell.get(key) ?? [];
        values.push([v, r[1 - axis], r[1 - axis] + r[3 - axis]]);
        byCell.set(key, values);
      }
    }
    return byCell;
  });
  function align(axis: number, n: number, from: number, length: number) {
    let value = n,
      best = 0;
    for (const [v, lo, hi] of candidates[axis].get(n) ?? []) {
      const overlap = Math.min(from + length, hi) - Math.max(from, lo);
      if (overlap > best) {
        value = v;
        best = overlap;
      }
    }
    return value;
  }
  return filled.map(([x, y, w, h]) => {
    const x0 = align(0, x, y, h),
      y0 = align(1, y, x, w);
    return [x0, y0, align(0, x + w, y, h) - x0, align(1, y + h, x, w) - y0];
  });
}

// Use the building bounds, rounded out to whole cells, so flood filling
// doesn't scale with the amount of empty land around the drawing.
export function enclosedFloor(walls: Rect[], unit: number) {
  if (!walls.length) return;
  const [x, z, width, depth] = extents(walls, [0, 0, 0, 0]);
  const left = Math.floor(x),
    back = Math.floor(z);
  const size = {
    w: Math.ceil(x + width) - left,
    h: Math.ceil(z + depth) - back,
  };
  const local = walls.map(([u, v, w, d]): Rect => [u - left, v - back, w, d]);
  const plan = { ...size, pixels: rasterize(size, local) };
  const { closed, mask } = footprint(plan, size.w * unit);
  if (!closed) return;
  return autoSlab(plan, local, mask).map(
    ([u, v, w, d]): Rect => [u + left, v + back, w, d],
  );
}

// Sweep wall, slab or trim rectangles into disjoint runs. A run can include
// arbitrary T-junctions and holes without allocating a building-sized bitmap.
export function region(add: Rect[], subtract: Rect[] = []): Rect[] {
  type Span = { x: number; end: number; cut: boolean };
  const events = new Map<number, Span[]>();
  function collect(rects: Rect[], cut: boolean) {
    for (const [x, z, w, d] of rects) {
      if (edge(w) <= 0 || edge(d) <= 0) continue;
      const span = { x: edge(x), end: edge(x + w), cut };
      for (const at of [edge(z), edge(z + d)]) {
        const row = events.get(at) ?? [];
        row.push(span);
        events.set(at, row);
      }
    }
  }
  collect(add, false);
  collect(subtract, true);
  const result: Rect[] = [];
  const active = new Set<Span>();
  const rows = [...events.keys()].sort((a, b) => a - b);
  let previous = new Map<number, Rect>();
  for (let j = 0; j < rows.length - 1; j++) {
    const z = rows[j];
    for (const span of events.get(z)!) {
      if (!active.delete(span)) active.add(span);
    }
    const changes = new Map<number, [number, number]>();
    for (const { x, end, cut } of active) {
      const i = cut ? 1 : 0;
      for (const k of [x, end]) {
        const delta = changes.get(k) ?? [0, 0];
        delta[i] += k === x ? 1 : -1;
        changes.set(k, delta);
      }
    }
    const next = new Map<number, Rect>();
    let solid = 0,
      hole = 0,
      start: number | undefined;
    for (const x of [...changes.keys()].sort((a, b) => a - b)) {
      const [ds, dh] = changes.get(x)!;
      solid += ds;
      hole += dh;
      if (solid && !hole) {
        start ??= x;
      } else if (start !== undefined) {
        const last = previous.get(start);
        const w = edge(x - start);
        const rect: Rect = last && last[2] === w ? last : [start, z, w, 0];
        if (rect !== last) result.push(rect);
        rect[3] = edge(rows[j + 1] - rect[1]);
        next.set(start, rect);
        start = undefined;
      }
    }
    previous = next;
  }
  return result;
}

export function extents(rects: Rect[], fallback: Rect): Rect {
  if (!rects.length) return fallback;
  let left = Infinity,
    back = Infinity,
    right = -Infinity,
    front = -Infinity;
  for (const [x, z, w, d] of rects) {
    left = Math.min(left, x);
    back = Math.min(back, z);
    right = Math.max(right, x + w);
    front = Math.max(front, z + d);
  }
  return [left, back, right - left, front - back];
}

export type Cut = { rect: Rect; sill: number; head: number };

// Walls include the solid outline before removing any opening. A low window
// retains its wall and skirting below the sill. A door cuts to the floor.
export function skirting(
  walls: Rect[],
  floor: Rect[],
  cuts: Cut[],
  unit: number,
) {
  const t = 0.013 / unit;
  const padded = walls.map(
    ([x, z, w, d]): Rect => [x - t, z - t, w + 2 * t, d + 2 * t],
  );
  const stops = cuts
    .filter((c) => c.sill < 0.095)
    .map(
      ({ rect: [x, z, w, d] }): Rect =>
        w > d ? [x, z - 2 * t, w, d + 4 * t] : [x - 2 * t, z, w + 4 * t, d],
    );
  const trim = region(padded, [...walls, ...stops]);
  return region(trim, region(trim, floor));
}

// Return the exposed faces only. Cancel shared run edges and emit horizontal
// faces only where the cross section changes at a sill or lintel.
export function shell(
  rects: Rect[],
  bottom: number,
  top: number,
  cuts: Cut[],
  unit: number,
  width: number,
  depth: number,
) {
  const vertices: number[] = [];
  const X = (v: number) => v * unit - width / 2;
  const Z = (v: number) => v * unit - depth / 2;
  type Point = [number, number, number];
  function quad(a: Point, b: Point, c: Point, d: Point, flip: boolean) {
    if (flip) vertices.push(...a, ...c, ...b, ...a, ...d, ...c);
    else vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  function cap(rects: Rect[], y: number, up: boolean) {
    for (const [x, z, w, d] of rects) {
      const a = X(x),
        b = X(x + w),
        c = Z(z),
        e = Z(z + d);
      quad([a, y, c], [b, y, c], [b, y, e], [a, y, e], up);
    }
  }
  function sides(runs: Rect[], lo: number, hi: number, alongX: boolean) {
    const lines = new Map<number, Map<number, number>>();
    for (const r of runs) {
      const a = alongX ? 0 : 1;
      const start = edge(r[a]),
        end = edge(r[a] + r[a + 2]);
      for (const sign of [-1, 1]) {
        const at = edge(r[1 - a] + (sign > 0 ? r[3 - a] : 0));
        const events = lines.get(at) ?? new Map<number, number>();
        events.set(start, (events.get(start) ?? 0) + sign);
        events.set(end, (events.get(end) ?? 0) - sign);
        lines.set(at, events);
      }
    }
    for (const [at, events] of lines) {
      let start = 0,
        sign = 0;
      const p = (u: number, y: number): Point =>
        alongX ? [X(u), y, Z(at)] : [X(at), y, Z(u)];
      for (const end of [...events.keys()].sort((a, b) => a - b)) {
        const delta = events.get(end)!;
        if (!delta) continue;
        if (sign)
          quad(
            p(start, lo),
            p(end, lo),
            p(end, hi),
            p(start, hi),
            alongX ? sign < 0 : sign > 0,
          );
        start = end;
        sign += delta;
      }
    }
  }
  const levels = [
    ...new Set([
      bottom,
      top,
      ...cuts
        .flatMap((c) => [c.sill, c.head])
        .filter((y) => y > bottom && y < top),
    ]),
  ].sort((a, b) => a - b);
  let prev: Rect[] = [];
  for (let i = 0; i < levels.length; i++) {
    const lo = levels[i],
      hi = levels[i + 1];
    const next =
      hi === undefined
        ? []
        : region(
            rects,
            cuts.filter((c) => c.sill <= lo && c.head > lo).map((c) => c.rect),
          );
    cap(region(prev, next), lo, true);
    cap(region(next, prev), lo, false);
    if (next.length) {
      sides(next, lo, hi, true);
      sides(next, lo, hi, false);
    }
    prev = next;
  }
  return vertices;
}
