import {
  enclosedFloor,
  extents,
  fitOpening,
  region,
  skirting,
  type Cut,
} from "./architecture.ts";
import { floorRects, wallRects, rasterize } from "./measured.ts";
import { dimensions, opening, openingHeights, type Item } from "./objects.ts";
import type { Plan, Rect } from "./plan.ts";
import { stairVoid } from "./stairs.ts";

function overlaps(a: Rect, b: Rect) {
  return (
    a[0] < b[0] + b[2] - 1e-7 &&
    b[0] < a[0] + a[2] - 1e-7 &&
    a[1] < b[1] + b[3] - 1e-7 &&
    b[1] < a[1] + a[3] - 1e-7
  );
}

// Resolve the drawing once per level. The physical meshes use the measured
// geometry, while navigation and flood filling keep their inexpensive masks.
export function structure(
  plan: Plan,
  width: number,
  height: number,
  below?: Plan,
) {
  const unit = width / plan.w;
  const drawn = wallRects(plan);
  const cuts: (Cut & { item: Item })[] = [];
  const bridges: Rect[] = [];
  const warnings = new Set<string>();
  for (const item of plan.items ?? []) {
    if (!opening(item)) continue;
    const vertical = !!(item.turn % 2);
    const [a, b] = dimensions(item).map((v) => v / unit);
    const fit = fitOpening(drawn, item.x, item.y, a, vertical, unit);
    const w = vertical ? b : a,
      d = vertical ? a : b;
    const rect: Rect = fit?.rect ?? [item.x - w / 2, item.y - d / 2, w, d];
    const { head, sill } = openingHeights(item, height);
    if (
      cuts.some((c) => overlaps(c.rect, rect) && c.sill < head && c.head > sill)
    ) {
      warnings.add("Overlapping openings. Move one to show both frames.");
      continue;
    }
    if (fit?.supported) bridges.push(fit.bridge);
    else if (fit) {
      if (region([rect], drawn).length) {
        warnings.add(
          "An opening extends past a wall. Check its width and position.",
        );
        continue;
      }
    } else
      warnings.add(
        "An opening is off the wall. Check its location and rotation.",
      );
    cuts.push({ rect, sill, head, item });
  }
  const walls = region([...drawn, ...bridges]);
  const enclosed = enclosedFloor(walls,unit);
  const explicit = floorRects(plan);
  const outline = explicit ?? enclosed;
  // A partial sketch remains editable without roofing an entire property.
  const site = extents([...walls, ...(outline ?? [])], [0, 0, plan.w, plan.h]);
  const support = region([...(outline ?? [site]), ...walls]);
  const voids: Rect[] = [];
  for (const o of plan.items ?? []) {
    if (
      o.kind === "Stairs" &&
      walls.some((r) => overlaps(r, stairVoid(o, unit)))
    )
      warnings.add("The stair crosses a wall. Check its position.");
  }
  for (const o of below?.items ?? []) {
    if (o.kind !== "Stairs") continue;
    const hole = stairVoid(o, unit);
    if (walls.some((r) => overlaps(r, hole))) {
      warnings.add("A wall crosses the stairwell. Check the upper floor.");
    }
    const [x, z, w, d] = hole;
    const clear = Math.min(w, d);
    const landing: Rect = [
      [x, z - clear, w, clear],
      [x + w, z, clear, d],
      [x, z + d, w, clear],
      [x - clear, z, clear, d],
    ][((o.turn % 4) + 4) % 4] as Rect;
    if (
      region([landing], support).length ||
      walls.some((r) => overlaps(r, landing))
    )
      warnings.add("Check the clear landing at the top of the stair.");
    voids.push(hole);
  }
  const floor = region(support, voids);
  const trim = skirting(walls, floor, cuts, unit);
  const standing = region(
    walls,
    cuts.filter((c) => c.sill === 0).map((c) => c.rect),
  );
  const collision = rasterize(
    plan,
    region(
      walls,
      cuts.filter((c) => c.item.kind === "Door").map((c) => c.rect),
    ),
  );
  const mask = rasterize(plan, floor);
  const coverage =
    support.reduce((n, r) => n + r[2] * r[3], 0) / (site[2] * site[3]);
  return {
    unit,
    walls,
    standing,
    trim,
    cuts,
    floor,
    support,
    site,
    coverage,
    collision,
    mask,
    closed: !!enclosed,
    warnings,
  };
}
