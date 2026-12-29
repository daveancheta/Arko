import { footprint } from "./footprint.ts";
import { paint, type Rect } from "./plan.ts";
import type { Plan } from "./plan.ts";
export type Level = {
  plan: Plan;
  height: number;
  finish: string;
  wall: string;
};
export type Stack = Level & { active?: number; others?: Level[] };
export function levels({
  plan,
  height,
  finish,
  wall,
  active = 0,
  others = [],
}: Stack) {
  const list = others.slice();
  list.splice(active, 0, { plan, height, finish, wall });
  return list;
}
export function focus(list: Level[], active: number) {
  return {
    ...list[active],
    active,
    others: list.filter((_, i) => i !== active),
  };
}
export function emptyPlan({ w, h }: Plan): Plan {
  return { w, h, pixels: new Uint8Array(w * h) };
}
export function resize(list: Level[], factor: number) {
  return list.map((level) => ({
    ...level,
    plan: {
      ...level.plan,
      items: level.plan.items?.map((o) => ({ ...o, scale: o.scale * factor })),
    },
  }));
}
export function drawArea(
  plan: Plan,
  width: number,
  rect: Rect,
  tool: "Room" | "Floor" | "Void",
  stroke: number,
) {
  const [x, y, a, b] = rect;
  if (tool === "Room" && Math.min(a, b) <= 2 * stroke) return plan;
  const next = { ...plan };
  if (tool === "Room") {
    next.pixels = plan.pixels.slice();
    for (const edge of [
      [x, y, a, stroke],
      [x, y + b - stroke, a, stroke],
      [x, y, stroke, b],
      [x + a - stroke, y, stroke, b],
    ] as Rect[])
      paint(next, edge);
    if (!plan.floor && footprint(next, width).closed) return next;
  }
  const auto = footprint(plan, width);
  next.floor =
    plan.floor?.slice() ??
    (auto.closed || tool === "Void"
      ? auto.mask
      : new Uint8Array(plan.w * plan.h));
  paint({ ...next, pixels: next.floor }, rect, tool === "Void");
  return next;
}
