import { enclosedFloor } from "./architecture.ts";
import type { Plan, Rect } from "./plan.ts";
import { isConnection, opening, type Item } from "./objects.ts";
import {
  clipRect,
  cutRects,
  editWalls,
  floorRects,
  rasterize,
  wallRects,
} from "./measured.ts";
export { cutRects, editWalls, floorRects, wallRects };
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
export const floorName = (index: number) =>
  index === 0 ? "Ground floor" : "Floor " + (index + 1);

// Only the originating floor owns a lift. Derived stops never get written
// into edit history, so moving or removing the shaft updates every floor.
export function servedLevels(stack: Stack) {
  const shafts: Item[] = [];
  return levels(stack).map((level) => {
    const { plan } = level;
    const result = shafts.length
      ? {
          ...level,
          plan: { ...plan, items: [...(plan.items ?? []), ...shafts] },
        }
      : level;
    for (const o of plan.items ?? []) if (o.kind === "Elevator") shafts.push(o);
    return result;
  });
}

export function copyStorey(plan: Plan, shellOnly: boolean): Plan {
  // Copying an outgoing flight directly over its own opening would put
  // the next flight in midair. Place the next flight on its own landing.
  const items = plan.items?.filter((o) =>
    shellOnly ? opening(o) : !isConnection(o) && !o.outdoor,
  );
  if (!shellOnly) return { ...plan, items, yard: undefined };
  const { w, h, walls, pixels, floor, slabs } = plan;
  return { w, h, walls, pixels, floor, slabs, items };
}
export function emptyPlan({ w, h }: Pick<Plan, "w" | "h">): Plan {
  return { w, h, pixels: new Uint8Array(w * h) };
}

// Bound the raster cost of flood fills and undo history on hectare-sized lots.
export function lotGrid(width: number, depth: number) {
  if (![width, depth].every((n) => Number.isFinite(n) && n >= 1 && n <= 400))
    throw new RangeError("Lot sides must be between 1 and 400 metres.");
  const step = [0.02, 0.025, 0.05, 0.1, 0.2].find(
    (n) => Math.max(width, depth) <= n * 2000,
  )!;
  const w = Math.round(width / step);
  const unit = width / w;
  return { w, h: Math.round(depth / unit), unit };
}

export function expandLot(
  list: Level[],
  oldWidth: number,
  width: number,
  depth: number,
) {
  const { w, h, unit } = lotGrid(width, depth);
  return list.map((level) => {
    const old = level.plan;
    const ratio = oldWidth / old.w / unit;
    const dx = (w - old.w * ratio) / 2;
    const dy = (h - old.h * ratio) / 2;
    if (dx < -0.00001 || dy < -0.50001)
      throw new RangeError("Expanding a lot cannot crop an existing floor.");
    const point = (x: number, y: number): [number, number] => [
      Math.round(dx + x * ratio),
      Math.round(dy + y * ratio),
    ];
    function box([x, y, a, b]: Rect): Rect {
      const [left, top] = point(x, y);
      const [right, bottom] = point(x + a, y + b);
      return [
        Math.min(w - 1, left),
        Math.min(h - 1, top),
        Math.max(1, right - left),
        Math.max(1, bottom - top),
      ];
    }
    function transform([x, y, a, b]: Rect): Rect {
      return [dx + x * ratio, dy + y * ratio, a * ratio, b * ratio];
    }
    const walls = wallRects(old).map(transform);
    const slabs = floorRects(old)?.map(transform);
    const plan: Plan = {
      w,
      h,
      walls,
      slabs,
      pixels: rasterize({ w, h }, walls),
      floor: slabs && rasterize({ w, h }, slabs),
      yard: old.yard?.map((p) => ({ ...p, rect: transform(p.rect) })),
      items: old.items?.map((o) => ({
        ...o,
        x: dx + o.x * ratio,
        y: dy + o.y * ratio,
      })),
    };
    if (old.source) {
      const source = new ImageData(w, h);
      for (let y = 0; y < h; y++) {
        const sy = Math.floor((y + 0.5 - dy) / ratio);
        if (sy < 0 || sy >= old.h) continue;
        for (let x = 0; x < w; x++) {
          const sx = Math.floor((x + 0.5 - dx) / ratio);
          if (sx < 0 || sx >= old.w) continue;
          const i = 4 * (sy * old.w + sx);
          source.data.set(old.source.data.subarray(i, i + 4), 4 * (y * w + x));
        }
      }
      plan.source = source;
    }
    if (old.survey)
      plan.survey = {
        unit,
        rooms: old.survey.rooms.map((r) => ({
          ...r,
          box: box(r.box),
          center: point(...r.center),
          runs: r.runs.map(box),
        })),
        walls: old.survey.walls.map((r) => ({ ...r, box: box(r.box) })),
        dimensions: old.survey.dimensions.map((d) => ({
          ...d,
          x: dx + d.x * ratio,
          y: dy + d.y * ratio,
        })),
      };
    return { ...level, plan };
  });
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
  const clipped = clipRect(plan, rect);
  if (!clipped) return plan;
  const [x, y, a, b] = clipped;
  let next = plan;
  if (tool === "Room") {
    if (Math.min(a, b) <= 2 * stroke || stroke <= 0) return plan;
    next = editWalls(plan, [
      [x, y, a, stroke],
      [x, y + b - stroke, a, stroke],
      [x, y + stroke, stroke, b - 2 * stroke],
      [x + a - stroke, y + stroke, stroke, b - 2 * stroke],
    ]);
    if (!plan.floor && enclosedFloor(wallRects(next), width / plan.w))
      return next;
  }
  let base = floorRects(plan);
  if (!base) {
    base =
      enclosedFloor(wallRects(plan), width / plan.w) ??
      (tool === "Void" ? [[0, 0, plan.w, plan.h]] : []);
  }
  const slabs = cutRects(base, clipped);
  if (tool !== "Void") slabs.push(clipped);
  return { ...next, slabs, floor: rasterize(plan, slabs) };
}
