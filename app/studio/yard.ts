import { region } from "./architecture.ts";
import { clipRect, cutRects } from "./measured.ts";
import { dimensions, type Item } from "./objects.ts";
import type { Plan, Rect } from "./plan";
import type { measureLevel } from "./structure";
import type { Surface } from "./materials";

export const grounds = {
  Lawn: { swatch: "#b7cf93", color: "#87a559", surface: "grass" },
  Path: { swatch: "#e2dace", color: "#f6e8d5", surface: "stone" },
  Patio: { swatch: "#e3b997", color: "#f3dac0", surface: "tile" },
  Deck: { swatch: "#b88256", color: "#c28e65", surface: "wood" },
  Driveway: { swatch: "#a3aaad", color: "#989a9a", surface: "concrete" },
  "Flower bed": { swatch: "#879f69", color: "#795a43", surface: "concrete" },
} satisfies Record<string, { swatch: string; color: string; surface: Surface }>;
export type Ground = keyof typeof grounds;
export type Patch = { kind: Ground; rect: Rect };
export const groundKinds = Object.keys(grounds) as Ground[];

export function clearYard(plan: Plan): Plan {
  return { ...plan, yard: [], items: plan.items?.filter((o) => !o.outdoor) };
}

export function yardPlacement(
  plan: Plan,
  layout: ReturnType<typeof measureLevel>,
  object: Item,
  porch?: Rect,
) {
  const [a, b] = dimensions(object).map((m) => m / layout.unit);
  const [w, d] = object.turn % 2 ? [b, a] : [a, b];
  const x = object.x - w / 2,
    y = object.y - d / 2;
  if (x < -1e-6 || y < -1e-6 || x + w > plan.w + 1e-6 || y + d > plan.h + 1e-6)
    return "Keep the object inside the lot or add a border.";
  if (
    (porch ? [...layout.support, porch] : layout.support).some(
      ([u, v, s, t]) =>
        x < u + s - 1e-6 &&
        x + w > u + 1e-6 &&
        y < v + t - 1e-6 &&
        y + d > v + 1e-6,
    )
  )
    return "Place outdoor objects clear of the building and porch.";
  return "";
}

// Paint replaces only the covered parts of earlier strokes. Lawn is the
// unpainted background, so growing a plot always extends the lawn.
export function paintYard(
  plan: Plan,
  kind: Ground,
  rect: Rect,
  protectedArea: Rect[] = [],
): Plan {
  const box = clipRect(plan, rect);
  if (!box) return plan;
  const painted = region([box], protectedArea);
  if (!painted.length) return plan;
  const yard = (plan.yard ?? []).flatMap((p) =>
    painted
      .reduce<Rect[]>((pieces, cut) => cutRects(pieces, cut), [p.rect])
      .map((rect) => ({ kind: p.kind, rect })),
  );
  if (kind !== "Lawn") for (const rect of painted) yard.push({ kind, rect });
  return { ...plan, yard };
}

// Resolve the porch in grid units once for both the drawing and the model.
export function frontPorch(
  layout: ReturnType<typeof measureLevel>,
  height: number,
): Rect | undefined {
  if (height <= 2.22) return;
  const { site, unit, cuts } = layout;
  const front = site[1] + site[3];
  const door = cuts.findLast(
    ({ item, rect: [, z, , d] }) =>
      item.kind === "Door" &&
      !(item.turn % 2) &&
      Math.abs(z + d / 2 - front) * unit < 0.38,
  );
  if (!door) return;
  const [x, , w] = door.rect;
  return [x + w / 2 - 1.57 / unit, front, 3.14 / unit, 1.59 / unit];
}

// Keep strokes separate from the structure so moving a wall reveals the
// original garden without affecting the slab, ceiling or room analysis.
export function yardAreas(plan: Plan, support: Rect[], porch?: Rect) {
  const protectedArea = porch ? [...support, porch] : support;
  const patches = plan.yard ?? [];
  const areas = new Map<Ground, Rect[]>();
  areas.set(
    "Lawn",
    region(
      [[0, 0, plan.w, plan.h]],
      [...protectedArea, ...patches.map((p) => p.rect)],
    ),
  );
  for (const kind of groundKinds) {
    if (kind === "Lawn") continue;
    const rects = patches.filter((p) => p.kind === kind).map((p) => p.rect);
    if (rects.length) areas.set(kind, region(rects, protectedArea));
  }
  return areas;
}
