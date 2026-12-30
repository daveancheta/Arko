import { servedLevels, type Stack } from "./levels.ts";
import {
  dimensions,
  isConnection,
  type Connection,
  type Item,
} from "./objects.ts";
import { landing, stairVoid } from "./stairs.ts";
import type { Rect } from "./plan";
import { measureLevel } from "./structure.ts";

export type Stop = {
  floor: number;
  x: number;
  y: number;
  heading: number;
  blocked: boolean;
};
export type Route = {
  kind: Connection;
  footprint: Rect;
  entrance: Stop;
  target: { x: number; z: number };
  dx: number;
  dz: number;
  stops: Stop[];
};

// Resolve measured landings once on entering Walk. The origin owns the
// connection, even when an upper floor only shows the incoming opening.
export function floorRoutes(
  design: Stack & { width: number },
  current?: Set<Item>,
): Route[] {
  const stack = servedLevels(design);
  const active = design.active ?? 0;
  const unit = design.width / design.plan.w;
  const blockedStops = new Map<number, Set<Item>>();
  if (current) blockedStops.set(active, current);
  function stop(o: Item, floor: number, upper: boolean): Stop {
    const { plan, height } = stack[floor];
    let obstacles = blockedStops.get(floor);
    if (!obstacles) {
      obstacles = measureLevel(
        plan,
        design.width,
        height,
        stack[floor - 1]?.plan,
      ).blocked;
      blockedStops.set(floor, obstacles);
    }
    const box = landing(o, unit, upper);
    const [x, y, w, h] = box;
    const outward = (o.turn + (upper && o.kind !== "Elevator" ? 2 : 0)) % 4;
    const blocked = obstacles.has(o);
    return {
      floor,
      x: x + w / 2,
      y: y + h / 2,
      heading: Math.PI - (outward * Math.PI) / 2,
      blocked,
    };
  }

  const routes: Route[] = [];
  const add = (o: Item & { kind: Connection }, origin: number, end: number) => {
    const here = stop(o, active, active !== origin);
    const dx = -Math.sin(here.heading),
      dz = -Math.cos(here.heading);
    const offset = dimensions(o)[1] / 2 + 0.025;
    const target = {
      x: (o.x - design.plan.w / 2) * unit + dx * offset,
      z: (o.y - design.plan.h / 2) * unit + dz * offset,
    };
    const stops: Stop[] = [];
    for (let floor = origin; floor <= end; floor++) {
      if (floor === active) continue;
      const dest = stop(o, floor, floor !== origin);
      stops.push({ ...dest, blocked: here.blocked || dest.blocked });
    }
    routes.push({
      kind: o.kind,
      footprint: stairVoid(o, unit),
      entrance: here,
      target,
      dx,
      dz,
      stops,
    });
  };
  for (const o of stack[active].plan.items ?? []) {
    if (!isConnection(o)) continue;
    if (o.kind === "Elevator") {
      const first = stack.findIndex((level) => level.plan.items?.includes(o));
      if (first < stack.length - 1) add(o, first, stack.length - 1);
    } else if (active < stack.length - 1) add(o, active, active + 1);
  }
  for (const o of stack[active - 1]?.plan.items ?? []) {
    if (isConnection(o) && o.kind !== "Elevator") add(o, active - 1, active);
  }
  return routes;
}

export function faceConnection(
  routes: Route[],
  point: { x: number; y: number },
) {
  const route = routes.find(
    ({ footprint: [x, y, w, h] }) =>
      point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h,
  );
  if (!route || route.entrance.blocked) return;
  const { x, y, heading } = route.entrance;
  return { x, y, heading: heading + Math.PI };
}
