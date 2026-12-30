import type { Batch } from "./build";
import { dimensions, elevatorRecess, parts, type Item } from "./objects.ts";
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
    ? "Add a floor above to connect the levels."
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

// Keep the finished floor under the lift doors. Placement, collision and
// approach positions still use the full footprint including the door trim.
export function slabOpening(o: Item, unit: number): Rect {
  const rect = stairVoid(o, unit);
  if (o.kind !== "Elevator") return rect;
  const axis = o.turn % 2 ? 0 : 1;
  const inset = rect[axis + 2] * elevatorRecess;
  rect[axis + 2] -= inset;
  if (o.turn === 1 || o.turn === 2) rect[axis] += inset;
  return rect;
}

// A lift opens onto the same side at every stop. Stairs and ladders
// enter from the foot of the flight and exit beyond its opposite edge.
export function landing(o: Item, unit: number, upper: boolean): Rect {
  const [x, z, w, d] = stairVoid(o, unit);
  const depth = Math.max(1, Math.min(1.25, dimensions(o)[0])) / unit;
  const side = (o.turn + (upper && o.kind !== "Elevator" ? 2 : 0)) % 4;
  const ends: Rect[] = [
    [x, z + d, w, depth],
    [x - depth, z, depth, d],
    [x, z - depth, w, depth],
    [x + w, z, depth, d],
  ];
  return ends[side];
}

// Guard the three edges of the well, leaving the arrival side open.
export function buildGuard(batch: Batch, o: Item, x: number, z: number) {
  const [w, d] = dimensions(o);
  const turn = o.turn % 4;
  const cos = [1, 0, -1, 0][turn],
    sin = [0, 1, 0, -1][turn];
  const t = Math.min(0.045, w / 5, d / 5);
  function bar(u: number, v: number, a: number, b: number, rail = false) {
    // A steel sill ties the uprights to the slab edge.
    if (rail)
      batch.block(
        "#403c35",
        x + u * cos - v * sin,
        0,
        z + u * sin + v * cos,
        turn % 2 ? b : a,
        0.036,
        turn % 2 ? a : b,
        "metal",
      );
    batch.block(
      rail ? "#a16c47" : "#403c35",
      x + u * cos - v * sin,
      rail ? 0.96 : 0.036,
      z + u * sin + v * cos,
      turn % 2 ? b : a,
      rail ? 0.05 : 0.924,
      turn % 2 ? a : b,
      rail ? "grain" : "metal",
    );
  }
  const count = Math.max(1, Math.ceil(d / 0.14));
  for (const side of [-1, 1]) {
    const u = (side * (w - t)) / 2;
    bar(u, -t / 2, t, d - t, true);
    for (let i = 0; i <= count; i++)
      bar(u, (d - t) * (i / count - 0.5), t * 0.45, t * 0.45);
  }
  bar(0, (d - t) / 2, w, t, true);
  const across = Math.ceil(w / 0.14);
  for (let i = 1; i < across; i++)
    bar((w - t) * (i / across - 0.5), (d - t) / 2, t * 0.45, t * 0.45);
}

type Point = [number, number, number];

export function buildLadder(
  batch: Batch,
  o: Item,
  x: number,
  z: number,
  rise: number,
) {
  const [width, depth] = dimensions(o);
  const turn = o.turn % 4;
  const cos = [1, 0, -1, 0][turn],
    sin = [0, 1, 0, -1][turn];
  for (const [color, u, y, v, w, h, d] of parts("Ladder", rise)) {
    batch.block(
      color,
      x + u * width * cos - v * depth * sin,
      y,
      z + u * width * sin + v * depth * cos,
      turn % 2 ? d * depth : w * width,
      h,
      turn % 2 ? w * width : d * depth,
      color === "#a16c47" ? "grain" : "metal",
    );
  }
}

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
