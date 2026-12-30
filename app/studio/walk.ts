import { extents, region } from "./architecture.ts";
import { dimensions, opening, type Item } from "./objects.ts";
import type { Plan, Rect } from "./plan";
import type { structure } from "./structure";
import type { Route } from "./routes";

export type Move = "forward" | "back" | "left" | "right";
export type Point = { x: number; z: number };
export type DoorAction = "Open door" | "Close door" | "Step back" | null;
export const eyeHeight = (height: number) => Math.min(1.6, height - 0.12);
const radius = 0.22;
const reach = 2.15;
const jambSize = (width: number, head: number) =>
  Math.min(0.033, width / 10, head / 10);
export const stopRatio = 0.42;

// Both the render mesh and navigation use this hinge and the same local
// offsets. Three's positive Y rotation turns +X toward -Z.
export function hingedDoor(
  o: Item,
  x: number,
  z: number,
  a: number,
  b: number,
  head: number,
) {
  const jamb = jambSize(a, head);
  const clear = a - 2 * jamb,
    gap = Math.min(0.003, jamb / 6);
  const thickness = Math.min(0.042, b * 0.55);
  const pin = Math.min(0.005, thickness / 6);
  const hinge = o.hinge === 1 ? 1 : -1;
  const swing = o.swing ? o.swing * (o.turn % 2 ? -1 : 1) : -hinge * 90;
  const side = hinge * Math.sign(swing);
  const closed = (-o.turn * Math.PI) / 2;
  const px = (hinge * (clear - gap)) / 2,
    pz = side * (b / 2 + pin);
  const width = clear - 2 * gap;
  return {
    x,
    z,
    closed,
    swing,
    jamb,
    clear,
    gap,
    thickness,
    pin,
    hinge,
    side,
    width,
    pivotX: x + Math.cos(closed) * px + Math.sin(closed) * pz,
    pivotZ: z - Math.sin(closed) * px + Math.cos(closed) * pz,
    u: (-hinge * (width + gap)) / 2,
    v: -side * (thickness / 2 + pin),
    progress: 0,
    open: false,
    paused: false,
  };
}
export type Door = ReturnType<typeof hingedDoor>;
export function doorAngle(door: Door, t = door.progress) {
  return door.closed + ((door.swing * Math.PI) / 180) * t * t * (3 - 2 * t);
}
function panel(door: Door, t = door.progress) {
  const yaw = doorAngle(door, t),
    cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  return {
    cos,
    sin,
    x: door.pivotX + cos * door.u + sin * door.v,
    z: door.pivotZ - sin * door.u + cos * door.v,
  };
}
function hitsDoor(door: Door, x: number, z: number, t = door.progress) {
  const p = panel(door, t);
  const dx = x - p.x,
    dz = z - p.z;
  const along = Math.max(0, Math.abs(dx * p.cos - dz * p.sin) - door.width / 2);
  const across = Math.max(
    0,
    Math.abs(dx * p.sin + dz * p.cos) - door.thickness / 2,
  );
  return along * along + across * across < radius * radius;
}

// Limit tip travel per sample. A dropped frame must not swing a door
// through someone standing in its arc. Resume once the arc is clear.
export function swingDoor(door: Door, eye: Point, seconds: number) {
  const distance = (door.open ? 1 : 0) - door.progress;
  if (!distance) return false;
  const delta =
    Math.sign(distance) * Math.min(Math.abs(distance), seconds / 0.82);
  const steps = Math.max(
    1,
    Math.ceil(
      (((Math.abs(delta * door.swing) * Math.PI) / 180) * 1.5 * door.width) /
        0.04,
    ),
  );
  const start = door.progress;
  door.paused = false;
  for (let i = 1; i <= steps; i++) {
    const next = start + delta * (i / steps);
    if (hitsDoor(door, eye.x, eye.z, next)) {
      door.paused = true;
      break;
    }
    door.progress = next;
  }
  return start !== door.progress;
}

function pad([x, z, w, d]: Rect, r: number): Rect {
  return [x - r, z - r, w + 2 * r, d + 2 * r];
}
function intersects([x, z, w, d]: Rect, px: number, pz: number) {
  const dx = Math.max(x - px, px - x - w, 0),
    dz = Math.max(z - pz, pz - z - d, 0);
  return dx * dx + dz * dz < radius * radius;
}

// The line to a door must stay on the same side of intervening walls.
function crosses([x, z, w, d]: Rect, from: Point, to: Point) {
  let lo = 0,
    hi = 1;
  function clip(at: number, delta: number, min: number, max: number) {
    if (Math.abs(delta) < 1e-8) return at >= min && at <= max;
    const a = (min - at) / delta,
      b = (max - at) / delta;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    return lo <= hi;
  }
  return (
    clip(from.x, to.x - from.x, x, x + w) &&
    clip(from.z, to.z - from.z, z, z + d)
  );
}

export function walkSpace(
  layout: ReturnType<typeof structure>,
  plan: Plan,
  height: number,
  porch?: Rect,
) {
  const { unit } = layout;
  function world([x, z, w, d]: Rect): Rect {
    return [
      (x - plan.w / 2) * unit,
      (z - plan.h / 2) * unit,
      w * unit,
      d * unit,
    ];
  }
  const floors = layout.floor.map(world);
  if (plan.yard)
    floors.push(...region([[0, 0, plan.w, plan.h]], layout.support).map(world));
  if (porch) floors.push(porch);
  const bounds = extents(floors, [0, 0, 0, 0]);
  const holes = region([pad(bounds, 1)], floors);
  const passages: Rect[] = [];
  for (const cut of layout.cuts) {
    if (cut.item.kind !== "Door") continue;
    const [x, z, w, d] = world(cut.rect);
    const vertical = cut.item.turn % 2;
    const inset = jambSize(vertical ? d : w, cut.head) * (1 + stopRatio);
    if (cut.head - inset < eyeHeight(height) + 0.08) continue;
    passages.push(
      vertical
        ? [x, z + inset, w, d - 2 * inset]
        : [x + inset, z, w - 2 * inset, d],
    );
  }
  // Glass panels and frames remain solid even on a partially drawn wall.
  const solids = region(
    [...layout.walls.map(world), ...layout.cuts.map((c) => world(c.rect))],
    passages,
  );
  for (const o of plan.items ?? []) {
    if (
      opening(o) ||
      o.kind === "Rug" ||
      o.kind === "Beam" ||
      o.kind === "Parking bay"
    )
      continue;
    const [a, b] = dimensions(o);
    const [w, d] = o.turn % 2 ? [b, a] : [a, b];
    const x = (o.x - plan.w / 2) * unit,
      z = (o.y - plan.h / 2) * unit;
    if (o.kind === "Tree") {
      solids.push([x - w * 0.05, z - d * 0.05, w * 0.1, d * 0.1]);
    } else if (o.kind === "Pergola") {
      for (const u of [-0.46, 0.46])
        for (const v of [-0.46, 0.46])
          solids.push([
            x + (u - 0.0225) * w,
            z + (v - 0.0225) * d,
            0.045 * w,
            0.045 * d,
          ]);
    } else solids.push([x - w / 2, z - d / 2, w, d]);
  }
  if (porch) solids.push([porch[0] + 2.89, porch[1] + 0.1, 0.1, 1.24]);
  const blocks = [...solids, ...holes];
  return { blocks, bounds };
}
export type Space = ReturnType<typeof walkSpace>;

export function canStand(space: Space, doors: Door[], x: number, z: number) {
  const [u, v, w, d] = space.bounds;
  return (
    x >= u &&
    x <= u + w &&
    z >= v &&
    z <= v + d &&
    !space.blocks.some((r) => intersects(r, x, z)) &&
    !doors.some((door) => hitsDoor(door, x, z))
  );
}

// A plan tap or a rebuilt floor may land directly in an obstacle. Search
// the remaining measured floor for the nearest spot with body clearance.
export function safeStart(space: Space, doors: Door[], preferred: Point) {
  if (canStand(space, doors, preferred.x, preferred.z)) return preferred;
  const occupied = doors.map((door): Rect => {
    const { cos, sin, x, z } = panel(door);
    const w = Math.abs(cos) * door.width + Math.abs(sin) * door.thickness;
    const d = Math.abs(sin) * door.width + Math.abs(cos) * door.thickness;
    return [x - w / 2, z - d / 2, w, d];
  });
  const free = region(
    [space.bounds],
    [...space.blocks, ...occupied].map((r) => pad(r, radius + 0.001)),
  );
  let best: Point | undefined,
    distance = Infinity;
  for (const [x, z, w, d] of free) {
    const u = Math.max(x, Math.min(preferred.x, x + w)),
      v = Math.max(z, Math.min(preferred.z, z + d));
    const next = (preferred.x - u) ** 2 + (preferred.z - v) ** 2;
    if (next < distance) {
      best = { x: u, z: v };
      distance = next;
    }
  }
  return best;
}

export function nearbyDoor(
  space: Space,
  doors: Door[],
  eye: Point,
  heading: number,
) {
  let best: Door | undefined,
    score = Infinity;
  for (const door of doors) {
    // Keep an open leaf reachable from the side as well as the threshold.
    for (const target of [door, panel(door)]) {
      const dx = target.x - eye.x,
        dz = target.z - eye.z;
      const distance = Math.hypot(dx, dz);
      if (distance > reach) continue;
      const forward = -Math.sin(heading) * dx - Math.cos(heading) * dz;
      if (distance > 0.52 && forward < distance * 0.6) continue;
      const cost = distance + 0.8 * (distance - forward);
      if (cost >= score || space.blocks.some((r) => crosses(r, eye, target)))
        continue;
      best = door;
      score = cost;
    }
  }
  return best;
}

export function nearbyRoute(
  space: Space,
  doors: Door[],
  routes: Route[],
  eye: Point,
  heading: number,
) {
  let best: Route | undefined;
  let nearest = 1.85;
  for (const route of routes) {
    const { target, dx, dz } = route;
    const x = eye.x - target.x,
      z = eye.z - target.z;
    const distance = Math.hypot(x, z);
    if (
      distance >= nearest ||
      dx * x + dz * z < 0 ||
      Math.abs(dx * z - dz * x) > 0.95
    )
      continue;
    if (
      distance > 0.6 &&
      x * Math.sin(heading) + z * Math.cos(heading) < distance * 0.4
    )
      continue;
    if (space.blocks.some((block) => crosses(block, eye, target))) continue;
    if (
      doors.some((door) => {
        const p = panel(door);
        const local = (q: Point) => ({
          x: (q.x - p.x) * p.cos - (q.z - p.z) * p.sin,
          z: (q.x - p.x) * p.sin + (q.z - p.z) * p.cos,
        });
        return crosses(
          [-door.width / 2, -door.thickness / 2, door.width, door.thickness],
          local(eye),
          local(target),
        );
      })
    )
      continue;
    nearest = distance;
    best = route;
  }
  return best;
}

export function slide(
  space: Space,
  doors: Door[],
  eye: Point,
  dx: number,
  dz: number,
) {
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.04);
  for (let i = 0; i < steps; i++) {
    const x = eye.x + dx / steps,
      z = eye.z + dz / steps;
    if (canStand(space, doors, x, eye.z)) eye.x = x;
    if (canStand(space, doors, eye.x, z)) eye.z = z;
  }
}

// Integrate the exponential response exactly, including the short coast
// after release. Diagonal input has the same speed as walking straight.
export function stride(
  velocity: Point,
  held: ReadonlySet<Move>,
  heading: number,
  seconds: number,
) {
  const forward = Number(held.has("forward")) - Number(held.has("back"));
  const right = Number(held.has("right")) - Number(held.has("left"));
  const speed = 1.48 / Math.max(1, Math.hypot(forward, right));
  const tau = forward || right ? 0.105 : 0.067;
  const response = 1 - Math.exp(-seconds / tau);
  function integrate(axis: "x" | "z", target: number) {
    const change = (target - velocity[axis]) * response;
    velocity[axis] += change;
    if (!target && Math.abs(velocity[axis]) < 0.005) velocity[axis] = 0;
    return target * seconds - change * tau;
  }
  const sin = Math.sin(heading),
    cos = Math.cos(heading);
  return {
    x: integrate("x", (right * cos - forward * sin) * speed),
    z: integrate("z", (-forward * cos - right * sin) * speed),
  };
}
