import type { Batch } from "./build";
import { dimensions, type Item } from "./objects.ts";
import type { Rect } from "./plan";

export const slabThickness = 0.18;

export function stairFlight(o: Item, height: number, connected: boolean) {
  const [width, run] = dimensions(o);
  const target = height + (connected ? slabThickness : 0);
  // Prefer 16–18 cm risers and 26–30 cm treads within the drawn run.
  // A short run must never cause the stairs to grow into the next room.
  const min = Math.ceil(target / 0.18 - 1e-8);
  const max = Math.max(min, Math.floor(target / 0.16 + 1e-8));
  const count = Math.max(min, Math.min(max, Math.round(run / 0.28)));
  const riser = target / count;
  const risers = connected ? count : count - 1;
  const rise = connected ? target : height - riser;
  const tread = run / risers;
  const warning = !connected
    ? "Add a floor above to complete the stair."
    : tread < 0.26 - 1e-8
      ? `Short stair run. Allow ${(risers * 0.26).toFixed(2)} m for ${risers} steps at 26 cm.`
      : null;
  return { width, run, rise, risers, riser, tread, warning };
}

// The landing is flush with the next finished floor. Keep the opening in
// fractional plan coordinates so it meets the tread edges even on large lots.
export function stairVoid(o: Item, unit: number): Rect {
  const [width, run] = dimensions(o);
  const w = (o.turn % 2 ? run : width) / unit;
  const d = (o.turn % 2 ? width : run) / unit;
  return [o.x - w / 2, o.y - d / 2, w, d];
}

type Point = [number, number, number];

export function buildStair(
  batch: Batch,
  o: Item,
  x: number,
  z: number,
  height: number,
  connected: boolean,
) {
  const { width, run, rise, risers, riser, tread } = stairFlight(
    o,
    height,
    connected,
  );
  const oak: number[] = [];
  const plaster: number[] = [];
  const turn = ((o.turn % 4) + 4) % 4;
  const cos = [1, 0, -1, 0][turn];
  const sin = [0, 1, 0, -1][turn];
  // The unrotated flight climbs towards local -Z.
  function point(side: number, i: number, y: number): Point {
    const u = (side * width) / 2;
    const v = run / 2 - i * tread;
    return [x + u * cos - v * sin, y, z + u * sin + v * cos];
  }
  function quad(out: number[], a: Point, b: Point, c: Point, d: Point) {
    out.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  // One continuous shell, without the hidden partitions of stacked boxes.
  // The underside meets the underside of the upper floor at the landing.
  const underside = (i: number) => Math.max(0, i * riser - slabThickness);
  for (let i = 0; i < risers; i++) {
    const low = i * riser;
    const high = i + 1 === risers ? rise : (i + 1) * riser;
    const front = underside(i);
    const rear = underside(i + 1);
    quad(
      plaster,
      point(-1, i, low),
      point(1, i, low),
      point(1, i, high),
      point(-1, i, high),
    );
    quad(
      oak,
      point(-1, i, high),
      point(1, i, high),
      point(1, i + 1, high),
      point(-1, i + 1, high),
    );
    quad(
      plaster,
      point(-1, i, front),
      point(-1, i + 1, rear),
      point(1, i + 1, rear),
      point(1, i, front),
    );
    for (const side of [-1, 1]) {
      const base = point(side, i, front);
      const end = point(side, i + 1, rear);
      const back = point(side, i + 1, high);
      const start = point(side, i, low);
      const top = point(side, i, high);
      function triangle(a: Point, b: Point, c: Point) {
        if (side === 1) plaster.push(...a, ...b, ...c);
        else plaster.push(...a, ...c, ...b);
      }
      triangle(base, end, back);
      if (low > front) triangle(base, back, start);
      triangle(start, back, top);
    }
  }
  const bottom = underside(risers);
  quad(
    plaster,
    point(-1, risers, bottom),
    point(-1, risers, rise),
    point(1, risers, rise),
    point(1, risers, bottom),
  );
  batch.triangles("#a16c47", oak, "grain");
  batch.triangles("#fcfaf4", plaster, "wall");
}
