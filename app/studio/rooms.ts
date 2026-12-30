import { extents, region } from "./architecture.ts";
import { dimensions, opening, type Item, type Kind } from "./objects.ts";
import type { Plan, Rect } from "./plan";
import { structure } from "./structure.ts";

export const purposes = [
  "Living",
  "Bedroom",
  "Kitchen",
  "Kitchen & dining",
  "Dining",
  "Bathroom",
  "Office",
  "Hallway",
  "Keep as is",
] as const;
export type Purpose = (typeof purposes)[number];
export type Room = {
  runs: Rect[];
  box: Rect;
  area: number;
  purpose: Purpose;
  existing: Item[];
  doors: Rect[];
  windows: { rect: Rect; sill: number }[];
  walls: Rect[];
};

// Spatial calculations, including item centres, are in metres until commit.
export const area = (r: Rect) => r[2] * r[3];
export const pad = ([x, y, w, h]: Rect, a: number, b = a): Rect => [
  x - a,
  y - b,
  w + 2 * a,
  h + 2 * b,
];
export function overlap([x, y, w, h]: Rect, [u, v, s, t]: Rect) {
  return (
    Math.max(0, Math.min(x + w, u + s) - Math.max(x, u)) *
    Math.max(0, Math.min(y + h, v + t) - Math.max(y, v))
  );
}
export function footprint(o: Item): Rect {
  const [w, d] = dimensions(o);
  return centered(o, w, d);
}
export function centered(
  { x, y, turn }: Pick<Item, "x" | "y" | "turn">,
  w: number,
  d: number,
): Rect {
  return turn % 2 ? [x - d / 2, y - w / 2, d, w] : [x - w / 2, y - d / 2, w, d];
}
const flip = ([x, y, w, h]: Rect): Rect => [y, x, h, w];

// region() already combines horizontally adjacent spans. Only touch along
// a shared edge connects two spans, never a diagonal or a single corner.
export function components(runs: Rect[]) {
  const parent = runs.map((_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  }
  const ends = new Map<number, number[]>();
  const key = (y: number) => Math.round(y * 1e7);
  runs.forEach((r, i) => {
    const end = key(r[1] + r[3]);
    const indices = ends.get(end) ?? [];
    indices.push(i);
    ends.set(end, indices);
  });
  runs.forEach(([x, y, w], i) => {
    for (const j of ends.get(key(y)) ?? []) {
      const [u, , s] = runs[j];
      if (Math.min(x + w, u + s) - Math.max(x, u) > 1e-6)
        parent[root(j)] = root(i);
    }
  });
  const result = new Map<number, Rect[]>();
  runs.forEach((r, i) => {
    const id = root(i),
      group = result.get(id) ?? [];
    group.push(r);
    result.set(id, group);
  });
  return [...result.values()];
}

// An erased opening can be a passage even when there is no Door symbol.
// Seal only the analysis copy, retaining the gap as a circulation target.
function passages(walls: Rect[]) {
  const gaps: Rect[] = [];
  const rows = new Map<string, Rect>();
  for (const r of walls) {
    const [x, y, w, h] = r;
    if (h > 0.5 || w < 0.25) continue;
    const key = y + ":" + h,
      prev = rows.get(key);
    if (prev) {
      const start = prev[0] + prev[2],
        gap = x - start;
      if (gap >= 0.5 && gap <= 1.6) gaps.push([start, y, gap, h]);
    }
    rows.set(key, r);
  }
  return gaps;
}

function classify(room: Room, plan: Plan, unit: number): Purpose | undefined {
  const label = plan.survey?.rooms.find(
    ({ name, center: [x, y] }) =>
      name !== "Unclassified" &&
      room.runs.some(
        ([u, v, w, h]) =>
          x * unit >= u &&
          x * unit < u + w &&
          y * unit >= v &&
          y * unit < v + h,
      ),
  );
  const known = purposes.find((p) => p === label?.name);
  if (known) return known;
  const has = (...kinds: Kind[]) =>
    room.existing.some((o) => kinds.includes(o.kind));
  if (has("Car", "SUV", "Parking bay", "Pool")) return "Keep as is";
  if (has("Toilet", "Bath", "Shower", "Vanity")) return "Bathroom";
  if (has("Bed", "Nightstand")) return "Bedroom";
  if (has("Fridge", "Stove", "Counter", "Oven", "Dishwasher", "Island", "Sink"))
    return has("Dining table") ? "Kitchen & dining" : "Kitchen";
  if (has("Sofa", "TV console")) return "Living";
  if (has("Dining table")) return "Dining";
  if (has("Desk", "Office chair")) return "Office";
  if (has("Wardrobe", "Dresser")) return "Bedroom";
  const [, , w, d] = room.box;
  if (
    Math.min(w, d) < 1.45 ||
    Math.max(w, d) / Math.min(w, d) > 3.2 ||
    (room.area < 8 && room.doors.length > 1)
  )
    return "Hallway";
  const privacyWindows =
    room.windows.length > 0 && room.windows.every((w) => w.sill >= 1.5);
  if (
    room.area < 7 ||
    (room.area < 14 && privacyWindows && room.doors.length <= 1)
  )
    return "Bathroom";
}

export function detectRooms(
  plan: Plan,
  width: number,
  height: number,
  below?: Plan,
) {
  const layout = structure(plan, width, height, below);
  const { unit } = layout;
  const metres = (r: Rect): Rect => [
    r[0] * unit,
    r[1] * unit,
    r[2] * unit,
    r[3] * unit,
  ];
  const walls = region(layout.walls.map(metres));
  const gaps = [
    ...passages(walls),
    ...passages(region(walls.map(flip))).map(flip),
  ];
  const entrances = [...gaps],
    windows: Room["windows"] = [];
  for (const { item, rect, sill } of layout.cuts) {
    if (item.kind === "Door") entrances.push(metres(rect));
    else windows.push({ rect: pad(metres(rect), 0.12), sill });
  }
  const located = (o: Item) => ({ ...o, x: o.x * unit, y: o.y * unit });
  const objects = (plan.items ?? [])
    .filter((o) => !opening(o) && o.kind !== "Beam")
    .map(located);
  const doors = entrances.map((r) => {
    const depth = Math.max(0.95, r[2], r[3]) + 0.08;
    return r[2] > r[3] ? pad(r, 0.12, depth) : pad(r, depth, 0.12);
  });
  for (const [level, top] of [
    [plan, false],
    [below, true],
  ] as const) {
    for (const o of level?.items ?? []) {
      if (o.kind !== "Stairs") continue;
      const [x, y, w, d] = footprint(located(o));
      const landing = Math.max(1, dimensions(o)[0]);
      const ends: Rect[] = [
        [x, y + d, w, landing],
        [x - landing, y, landing, d],
        [x, y - landing, w, landing],
        [x + w, y, landing, d],
      ];
      doors.push(ends[(o.turn + (top ? 2 : 0)) % 4]);
    }
  }
  // Exclude open land, including explicit exterior slabs. Clip the resulting
  // envelopes to the actual supported floor (including upper stair voids).
  const bounds = pad(extents(walls, [0, 0, 0, 0]), 1);
  const enclosed = components(region([bounds], [...walls, ...gaps]))
    .filter((rs) => !rs.some((r) => Math.abs(r[0] - bounds[0]) < 1e-6))
    .flat();
  const floor = layout.floor.map(metres);
  const runs = region(enclosed, region([bounds], floor));
  const rooms: Room[] = [];
  const unknown: Room[] = [];
  for (const group of components(runs)) {
    const size = group.reduce((n, r) => n + area(r), 0);
    if (size < 1) continue;
    const box = extents(group, group[0]);
    const touches = (r: Rect) =>
      overlap(r, box) > 1e-6 && group.some((s) => overlap(r, s) > 1e-6);
    const room: Room = {
      box,
      area: size,
      runs: group,
      purpose: "Keep as is",
      doors: doors.filter(touches),
      windows: windows.filter((w) => touches(w.rect)),
      walls: walls.filter((r) => overlap(pad(box, 0.05), r) > 0),
      existing: objects.filter((o) => touches(footprint(o))),
    };
    const kind = classify(room, plan, unit);
    if (kind) room.purpose = kind;
    else unknown.push(room);
    rooms.push(room);
  }
  // Size is a fallback only. Allocate shared spaces before private ones.
  unknown.sort((a, b) => b.area - a.area);
  if (!rooms.some((r) => r.purpose === "Living") && unknown.length)
    unknown.shift()!.purpose = "Living";
  if (
    !rooms.some((r) => r.purpose.startsWith("Kitchen")) &&
    unknown.length >= 2
  ) {
    const kitchen = unknown.shift()!;
    kitchen.purpose = kitchen.area >= 17 ? "Kitchen & dining" : "Kitchen";
  }
  for (const room of unknown) room.purpose = "Bedroom";
  return { unit, rooms, walls };
}
