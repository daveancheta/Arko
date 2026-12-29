import { footprint } from "./footprint.ts";
import { paint, solids, type Rect } from "./plan.ts";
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
    function raster(pixels: Uint8Array) {
      const next = { w, h, pixels: new Uint8Array(w * h) };
      for (const rect of solids({ ...old, pixels })) paint(next, box(rect));
      return next.pixels;
    }
    const plan: Plan = {
      w,
      h,
      pixels: raster(old.pixels),
      floor: old.floor && raster(old.floor),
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
