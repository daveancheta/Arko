import type { Rect } from "./plan";
import { dimensions, opening, type Item } from "./objects.ts";

export type Site = {
  left: number;
  right: number;
  front: number;
  back: number;
  entry: number | null;
  reserved: Rect[];
  exits: Rect[];
};

// The landscape is generated outside the envelope. Keep a route out of
// perimeter doors even when there is no porch or the door faces sideways.
export function reserveExit(
  site: Site,
  x: number,
  z: number,
  width: number,
  vertical: boolean,
) {
  const half = Math.max(0.84, width / 2 + 0.25);
  if (vertical) {
    if (Math.abs(x - site.left) < 0.38)
      site.exits.push([site.left - 5, z - half, 5, 2 * half]);
    if (Math.abs(x - site.right) < 0.38)
      site.exits.push([site.right, z - half, 5, 2 * half]);
  } else {
    if (Math.abs(z - site.back) < 0.38)
      site.exits.push([x - half, site.back - 5, 2 * half, 5]);
    if (Math.abs(z - site.front) < 0.38) {
      site.exits.push([x - half, site.front, 2 * half, 5]);
      site.entry = x;
    }
  }
}

// Extend the end of a path beyond the property so the generated shrubs
// and fences leave clearance at the edge of the drawing.
export function reserveApproach(site: Site, [x, z, w, d]: Rect) {
  if (x <= site.left + 1e-6) site.exits.push([site.left - 5, z, 5, d]);
  if (x + w >= site.right - 1e-6) site.exits.push([site.right, z, 5, d]);
  if (z <= site.back + 1e-6) site.exits.push([x, site.back - 5, w, 5]);
  if (z + d >= site.front - 1e-6) site.exits.push([x, site.front, w, 5]);
}

export function reserveObjects(
  site: Site,
  items: Item[],
  unit: number,
  width: number,
  depth: number,
) {
  for (const o of items) {
    if (opening(o)) continue;
    const [a, b] = dimensions(o);
    const [w, d] = o.turn % 2 ? [b, a] : [a, b];
    const x = o.x * unit - (width + w) / 2,
      z = o.y * unit - (depth + d) / 2;
    if (
      x < site.left - 0.001 ||
      x + w > site.right + 0.001 ||
      z < site.back - 0.001 ||
      z + d > site.front + 0.001
    )
      site.reserved.push([x, z, w, d]);
  }
}

export function available(
  site: Site,
  x: number,
  z: number,
  rx: number,
  rz = rx,
  paving = false,
) {
  const covers = ([u, v, w, d]: Rect) =>
    x + rx > u && x - rx < u + w && z + rz > v && z - rz < v + d;
  return !site.reserved.some(covers) && (paving || !site.exits.some(covers));
}

export function streetCentre(site: Site) {
  return site.reserved.reduce(
    (centre, [, z, , depth]) => Math.max(centre, z + depth + 5),
    site.front + 10,
  );
}

// Sample a band around the footprint, not around the lot centre. Bound the
// number of plants even on very large or long and narrow buildings.
export function perimeter(site: Site, spacing: number, limit: number) {
  const w = site.right - site.left,
    d = site.front - site.back;
  const step = Math.max(spacing, (2 * (w + d)) / limit);
  const samples = [];
  for (const sign of [-1, 1]) {
    for (const alongX of [true, false]) {
      const length = alongX ? w : d;
      const n = Math.max(1, Math.floor(length / step));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        samples.push({
          x: alongX ? site.left + w * t : sign < 0 ? site.left : site.right,
          z: alongX ? (sign < 0 ? site.back : site.front) : site.back + d * t,
          dx: alongX ? 0 : sign,
          dz: alongX ? sign : 0,
        });
      }
    }
  }
  return samples;
}
