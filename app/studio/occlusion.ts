import type { BufferGeometry } from "three";
import { extents } from "./architecture.ts";
import type { Rect } from "./plan.ts";

// Each strip fades inward from both ends. Use half a strip for a face with
// one concave corner. Group similar lengths to bound texture size per level.
export const spans = [0.5, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];

export function wallUVs(
  geometry: BufferGeometry,
  height: number,
  shell: boolean,
) {
  const { position: p, normal: n } = geometry.attributes;
  const uv = new Float32Array(p.count * 2);
  const neutral = 1 - 0.5 / spans.length;
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = neutral;
    uv[i * 2 + 1] = Math.abs(n.getY(i)) > 0.5 ? 0.5 : p.getY(i) / height;
  }
  if (!shell) return uv;

  // shell() emits each wall face as six vertices. Vertices 0 and 1 are at
  // opposite ends, with 0 at the lower coordinate and the base of this band.
  // A concave joint has a perpendicular face pointing into the current span.
  const faces = new Set<string>();
  const key = (i: number, end: number, nx: number, nz: number) =>
    [p.getX(i + end), p.getY(i), p.getZ(i + end), nx, nz].join(",");
  for (let i = 0; i < p.count; i += 6) {
    if (n.getY(i)) continue;
    faces.add(key(i, 0, n.getX(i), n.getZ(i)));
    faces.add(key(i, 1, n.getX(i), n.getZ(i)));
  }
  for (let i = 0; i < p.count; i += 6) {
    if (n.getY(i)) continue;
    const dx = Math.abs(n.getZ(i)),
      dz = Math.abs(n.getX(i));
    const left = faces.has(key(i, 0, dx, dz));
    const right = faces.has(key(i, 1, -dx, -dz));
    if (!left && !right) continue;
    const axis = (j: number) => (dx ? p.getX(j) : p.getZ(j));
    const length = (axis(i + 1) - axis(i)) * (left && right ? 1 : 2);
    const strip = spans.reduce(
      (best, span, j) =>
        Math.abs(span - length) < Math.abs(spans[best] - length) ? j : best,
      0,
    );
    for (let j = i; j < i + 6; j++) {
      const u = axis(j) === axis(i) ? (left ? 0 : 0.5) : (right ? 1 : 0.5);
      uv[j * 2] = (strip + u) / spans.length;
    }
  }
  return uv;
}

// Intersect the occluder and receiver bounds before baking. A larger lot or
// a tree away from the slab shouldn't reduce the resolution under a chair.
export function contactArea(receivers: Rect, blockers: Rect[], unit: number) {
  const [x, z, w, d] = receivers;
  const [bx, bz, bw, bd] = extents(blockers, receivers);
  // Four times the widest blur keeps clamped edge samples white.
  const margin = 0.8;
  const left = Math.max(x, bx) * unit - margin;
  const back = Math.max(z, bz) * unit - margin;
  const width = Math.min(x + w, bx + bw) * unit + margin - left;
  const depth = Math.min(z + d, bz + bd) * unit + margin - back;
  if (width <= 0 || depth <= 0) return;
  const scale = Math.min(96, 1024 / Math.max(width, depth));
  return {
    x: left,
    z: back,
    scale,
    width: Math.round(width * scale) || 1,
    depth: Math.round(depth * scale) || 1,
  };
}
