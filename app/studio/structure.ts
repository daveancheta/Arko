import {
  enclosedFloor,
  extents,
  fitOpening,
  region,
  skirting,
  type Cut,
} from "./architecture.ts";
import { floorRects, wallRects, rasterize } from "./measured.ts";
import {
  dimensions,
  isConnection,
  opening,
  openingHeights,
  type Item,
} from "./objects.ts";
import type { Plan, Rect } from "./plan.ts";
import { landing, slabOpening, stairVoid } from "./stairs.ts";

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
export function measureLevel(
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
  const enclosed = enclosedFloor(walls, unit);
  const explicit = floorRects(plan);
  const outline = explicit ?? enclosed;
  // A partial sketch remains editable without roofing an entire property.
  const site = extents([...walls, ...(outline ?? [])], [0, 0, plan.w, plan.h]);
  const support = region([
    ...(outline ?? (plan.yard && !walls.length ? [] : [site])),
    ...walls,
  ]);
  const incoming = below?.items?.filter(isConnection) ?? [];
  const floor = region(
    support,
    incoming.map((o) => slabOpening(o, unit)),
  );
  // Use the same checks for editor guidance and Walk destinations.
  const blocked = new Set<Item>();
  const objects = new Set([...(plan.items ?? []), ...incoming]);
  for (const o of objects) {
    if (!isConnection(o)) continue;
    const upper = incoming.includes(o);
    const box = landing(o, unit, upper);
    const well = stairVoid(o, unit);
    const name =
      o.kind === "Stairs"
        ? "stairwell"
        : o.kind === "Ladder"
          ? "ladder hatch"
          : "elevator shaft";
    const label = o.kind.toLowerCase();
    let issue: string | undefined;
    if (!walls.length && !explicit)
      issue = `Draw a room or slab for the ${label}.`;
    else if (walls.some((r) => overlaps(r, well)))
      issue = `A wall crosses the ${name}. Check its position.`;
    else if (region([well], support).length)
      issue = `Keep the ${name} within the floor outline.`;
    else if (dimensions(o)[0] < 0.46)
      issue = `The ${name} is too narrow for Walk.`;
    else if (region([box], floor).length || walls.some((r) => overlaps(r, box)))
      issue = `Leave a clear landing at the ${label}.`;
    else
      for (const other of objects) {
        if (
          other === o ||
          other.kind === "Rug" ||
          other.kind === "Beam" ||
          other.kind === "Parking bay"
        )
          continue;
        const r = stairVoid(other, unit);
        if (overlaps(r, box) || overlaps(r, well)) {
          issue = `Move the ${other.kind.toLowerCase()} clear of the ${label} and landing.`;
          break;
        }
      }
    if (issue) {
      blocked.add(o);
      warnings.add(issue);
    }
  }
  return {
    unit,
    walls,
    cuts,
    floor,
    support,
    site,
    closed: !!enclosed,
    warnings,
    blocked,
  };
}

// Off-screen stops only need measured rectangles, never the full masks.
export function structure(
  plan: Plan,
  width: number,
  height: number,
  below?: Plan,
) {
  const measured = measureLevel(plan, width, height, below);
  const { walls, floor, cuts, unit, support, site } = measured;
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
    ...measured,
    standing,
    trim,
    coverage,
    collision,
    mask,
  };
}
