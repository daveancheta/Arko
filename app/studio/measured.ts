import { paint, solids, type Plan, type Rect } from "./plan.ts";

export function gridCoordinate(
  position: number,
  limit: number,
  unit: number,
  snap: boolean,
) {
  const value = snap
    ? Math.round(position * unit * 10) / (10 * unit)
    : position;
  return Math.max(0, Math.min(limit, value));
}

// Keep full thickness even against the site boundary. Dragging a room
// specifies the outer face, whereas a free wall follows its centreline.
export function strokeRect(
  { w, h }: Pick<Plan, "w" | "h">,
  [x, y]: [number, number],
  [a, b]: [number, number],
  tool: "area" | "wall" | "erase",
  thickness: number,
): Rect {
  const dx = Math.abs(x - a),
    dy = Math.abs(y - b);
  const left = Math.min(x, a),
    top = Math.min(y, b);
  if (tool === "area") return [left, top, dx, dy];
  const r = thickness / 2;
  if (tool === "erase")
    return [left - r, top - r, dx + thickness, dy + thickness];
  const offset = (value: number, limit: number) =>
    Math.max(0, Math.min(limit - thickness, value - r));
  return dx >= dy
    ? [
        Math.max(0, left - r),
        offset(y, h),
        Math.min(w, left + dx + r) - Math.max(0, left - r),
        thickness,
      ]
    : [
        offset(x, w),
        Math.max(0, top - r),
        thickness,
        Math.min(h, top + dy + r) - Math.max(0, top - r),
      ];
}

// Imported drawings and older plans initially have only raster masks.
export function wallRects(plan: Plan): Rect[] {
  return plan.walls ?? solids(plan);
}

export function floorRects(plan: Plan): Rect[] | undefined {
  if (!plan.floor) return undefined;
  return plan.slabs ?? solids({ ...plan, pixels: plan.floor });
}

const epsilon = 1e-8;

// Split intersecting rectangles at the exact edges of a cut. The four
// surviving strips are disjoint, including at corners and T junctions.
export function cutRects(rects: Rect[], [x, y, w, h]: Rect): Rect[] {
  const result: Rect[] = [];
  for (const rect of rects) {
    const [u, v, a, b] = rect;
    const left = Math.max(x, u),
      right = Math.min(x + w, u + a);
    const top = Math.max(y, v),
      bottom = Math.min(y + h, v + b);
    if (right - left <= epsilon || bottom - top <= epsilon) {
      result.push(rect);
      continue;
    }
    if (top - v > epsilon) result.push([u, v, a, top - v]);
    if (v + b - bottom > epsilon) result.push([u, bottom, a, v + b - bottom]);
    if (left - u > epsilon) result.push([u, top, left - u, bottom - top]);
    if (u + a - right > epsilon)
      result.push([right, top, u + a - right, bottom - top]);
  }
  return result;
}

export function clipRect(
  { w, h }: Pick<Plan, "w" | "h">,
  [x, y, a, b]: Rect,
): Rect | undefined {
  const left = Math.max(0, x),
    top = Math.max(0, y);
  const width = Math.min(w, x + a) - left,
    height = Math.min(h, y + b) - top;
  if (width > epsilon && height > epsilon) return [left, top, width, height];
}

function rasterSpan(start: number, size: number, limit: number) {
  const lo = Math.max(0, start);
  const hi = Math.min(limit, start + size);
  if (hi <= lo) return [0, 0];
  const first = Math.round(lo),
    last = Math.round(hi);
  // If both faces round to the same cell edge, use the pixel containing
  // the centre of the partition. A full-cell shift can change a footprint.
  return first === last
    ? [Math.floor((lo + hi) / 2), 1]
    : [first, last - first];
}

export function rasterRect(
  { w, h }: Pick<Plan, "w" | "h">,
  [x, y, a, b]: Rect,
): Rect {
  const [left, width] = rasterSpan(x, a, w),
    [top, depth] = rasterSpan(y, b, h);
  return [left, top, width, depth];
}

// Round only the compatibility copy. Even a subpixel partition must leave
// a barrier on that copy, otherwise flood fill will leak into adjacent rooms.
export function rasterize({ w, h }: Pick<Plan, "w" | "h">, rects: Rect[]) {
  const mask = { w, h, pixels: new Uint8Array(w * h) };
  for (const rect of rects) paint(mask, rasterRect(mask, rect));
  return mask.pixels;
}

export function editWalls(plan: Plan, strokes: Rect[], erase = false): Plan {
  let walls = wallRects(plan);
  for (const stroke of strokes) {
    const clipped = clipRect(plan, stroke);
    if (!clipped) continue;
    walls = cutRects(walls, clipped);
    if (!erase) walls.push(clipped);
  }
  return { ...plan, walls, pixels: rasterize(plan, walls) };
}
