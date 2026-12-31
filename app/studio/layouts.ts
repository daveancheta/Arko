import type { FloorInput } from "./plan-edits.ts";
import type { Rect, Plan } from "./plan.ts";
import { extents } from "./architecture.ts";
import { editWalls, wallRects } from "./measured.ts";
import { item, sizes, isConnection } from "./objects.ts";
import { detectRooms, overlap, type Purpose } from "./rooms.ts";
import { measureLevel } from "./structure.ts";
import { furnishRoom } from "./furnish.ts";

export const uses = [
  "Living",
  "Kitchen",
  "Kitchen & dining",
  "Dining",
  "Office",
  "Bedroom",
  "Bathroom",
  "Hallway",
] as const;
type Space = { purpose: Purpose; box: Rect };
export function bounds({ plan, width }: FloorInput) {
  return extents(wallRects(plan), [0, 0, plan.w, plan.h]).map(
    (n) => (n * width) / plan.w,
  ) as Rect;
}

// Coordinates are local to the building. Shared edges describe wall centrelines.
export function buildLayout(
  input: FloorInput,
  raw: unknown,
  beds: number,
  baths: number,
  office = false,
) {
  const { plan, width, height } = input;
  if (input.multiple || plan.items?.some(isConnection))
    throw Error("Whole-house layouts need a single floor.");
  const [ox, oy, w, h] = bounds(input),
    unit = width / plan.w;
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > 14)
    throw Error("Provide 3 to 14 rooms.");
  const spaces: Space[] = raw.map((r) => {
    if (
      !r ||
      !uses.includes(r.purpose) ||
      ![r.x, r.y, r.width, r.depth].every(Number.isFinite)
    )
      throw Error("Each room needs a purpose and four numeric dimensions.");
    const { x, y, width: a, depth: b, purpose } = r;
    const min =
      purpose === "Bedroom"
        ? 2.7
        : purpose === "Bathroom"
          ? 1.6
          : purpose === "Hallway"
            ? 1.25
            : 2;
    if (
      Math.min(a, b) < min ||
      x < 0 ||
      y < 0 ||
      x + a > w + 0.001 ||
      y + b > h + 0.001
    )
      throw Error(purpose + " is too small or outside the footprint.");
    return { purpose, box: [x, y, a, b] };
  });
  const count = (p: Purpose) => spaces.filter((s) => s.purpose === p).length;
  if (
    count("Bedroom") !== beds ||
    count("Bathroom") !== baths ||
    !count("Living") ||
    (office && !count("Office"))
  )
    throw Error("Missing or incorrect requested rooms.");
  const items = plan.items?.filter((o) => o.outdoor) ?? [];
  const walls: Rect[] = [];
  const t = 0.16;
  type Edge = {
    a: number;
    b: number;
    vertical: boolean;
    at: number;
    lo: number;
    hi: number;
  };
  const edges: Edge[] = [];
  const outside: Edge[] = [];
  for (const [i, { box }] of spaces.entries()) {
    const [x, y, a, b] = box;
    if (spaces.slice(0, i).some((s) => overlap(box, s.box) > 1e-6))
      throw Error("Rooms overlap. Align their shared edges.");
    for (const vertical of [false, true]) {
      const lo = vertical ? y : x,
        hi = lo + (vertical ? b : a),
        limit = vertical ? w : h;
      for (const sign of [-1, 1]) {
        const pos = (vertical ? x : y) + (sign === 1 ? (vertical ? a : b) : 0);
        const at = Math.max(t / 2, Math.min(limit - t / 2, pos));
        walls.push(
          vertical
            ? [at - t / 2, lo, t, hi - lo]
            : [lo, at - t / 2, hi - lo, t],
        );
        for (const [
          j,
          {
            box: [u, v, c, d],
          },
        ] of spaces.entries()) {
          if (i >= j) continue;
          const opposite =
            (vertical ? u : v) + (sign === -1 ? (vertical ? c : d) : 0);
          if (Math.abs(opposite - pos) > 0.001) continue;
          const start = Math.max(lo, vertical ? v : u),
            end = Math.min(hi, vertical ? v + d : u + c);
          if (end - start >= 1.4)
            edges.push({ a: i, b: j, vertical, at, lo: start, hi: end });
        }
        if (Math.abs(pos - (sign === 1 ? limit : 0)) < 0.001)
          outside.push({ a: i, b: -1, vertical, at, lo, hi });
      }
    }
  }
  function opening(
    edge: Edge,
    kind: "Door" | "Window" | "High window",
    center = (edge.lo + edge.hi) / 2,
  ) {
    const { vertical, at, lo, hi } = edge;
    items.push(
      item(
        kind,
        (ox + (vertical ? at : center)) / unit,
        (oy + (vertical ? center : at)) / unit,
        vertical ? 1 : 0,
        Math.min(1, (hi - lo - 0.42) / sizes[kind][0]),
      ),
    );
  }
  // Grow a door network from the entrance, never routing through private rooms.
  const publicSpace = (i: number) =>
    ["Living", "Hallway", "Dining", "Kitchen", "Kitchen & dining"].includes(
      spaces[i].purpose,
    );
  const entry = outside
    .filter((e) => publicSpace(e.a) && e.hi - e.lo >= 1.5)
    .sort((a, b) => {
      const score = (e: Edge) =>
        Number(!e.vertical && e.at > h / 2) * 10 +
        Number(spaces[e.a].purpose === "Living") * 5 +
        (e.hi - e.lo) / 100;
      return score(b) - score(a);
    })[0];
  if (!entry)
    throw Error("Connect a common room to an exterior wall for the entrance.");
  const old = plan.items?.find(
    (o) => o.kind === "Door" && Math.abs(o.y * unit - oy - h) < 0.3,
  );
  const doorX =
    old && !entry.vertical && entry.at > h / 2
      ? Math.max(entry.lo + 0.8, Math.min(entry.hi - 0.8, old.x * unit - ox))
      : (entry.lo + entry.hi) / 2;
  opening(entry, "Door", doorX);
  const seen = new Set([entry.a]);
  edges.sort((a, b) => b.hi - b.lo - (a.hi - a.lo));
  while (seen.size < spaces.length) {
    const edge = edges.find(
      ({ a, b }) =>
        seen.has(a) !== seen.has(b) && publicSpace(seen.has(a) ? a : b),
    );
    if (!edge)
      throw Error(
        "Each room needs a shared wall of at least 1.4 m with a reachable common space.",
      );
    opening(edge, "Door");
    seen.add(edge.a);
    seen.add(edge.b);
  }
  for (const [i, s] of spaces.entries()) {
    if (s.purpose === "Hallway") continue;
    const window = outside
      .filter((e) => e.a === i && e !== entry)
      .sort((a, b) => b.hi - b.lo - (a.hi - a.lo))[0];
    if (window)
      opening(window, s.purpose === "Bathroom" ? "High window" : "Window");
    else if (entry.a === i && entry.hi - entry.lo > 3.5) {
      const left = doorX - entry.lo > entry.hi - doorX;
      opening(
        {
          ...entry,
          lo: left ? entry.lo : doorX + 0.68,
          hi: left ? doorX - 0.68 : entry.hi,
        },
        "Window",
      );
    } else if (s.purpose === "Bedroom")
      throw Error("Bedrooms need a window on the building perimeter.");
  }
  const next = editWalls(
    {
      w: plan.w,
      h: plan.h,
      pixels: new Uint8Array(plan.w * plan.h),
      items,
      yard: plan.yard,
    },
    walls.map(([x, y, a, b]) => [
      (x + ox) / unit,
      (y + oy) / unit,
      a / unit,
      b / unit,
    ]),
  );
  const model = measureLevel(next, width, height);
  if (!model.closed || model.warnings.size)
    throw Error("A door or window does not fit the walls.");
  const found = detectRooms(next, width, height).rooms;
  if (found.length !== spaces.length)
    throw Error("Room boundaries leave gaps or unintended enclosed spaces.");
  for (const {
    purpose,
    box: [x, y, a, b],
  } of spaces) {
    const index = found.findIndex((r) =>
      r.runs.some(
        ([u, v, c, d]) =>
          ox + x + a / 2 >= u &&
          ox + x + a / 2 <= u + c &&
          oy + y + b / 2 >= v &&
          oy + y + b / 2 <= v + d,
      ),
    );
    if (index < 0) throw Error("Room boundaries do not match the proposal.");
    const [room] = found.splice(index, 1);
    const furnish: Purpose[] =
      purpose === "Living" && !count("Kitchen") && !count("Kitchen & dining")
        ? ["Kitchen & dining", "Living"]
        : [purpose];
    for (const use of furnish) {
      const added = furnishRoom(room, use, use === "Office" ? 1 : 0);
      items.push(...added.map((o) => ({ ...o, x: o.x / unit, y: o.y / unit })));
      room.existing.push(...added);
    }
  }
  return next;
}

// Partition along either axis. The remaining space is a shared kitchen and living area.
export function alternatives(
  input: FloorInput,
  beds: number,
  baths: number,
  office: boolean,
) {
  const [, , w, h] = bounds(input);
  const plans: Plan[] = [];
  const program = [
    ...Array(beds).fill("Bedroom"),
    ...Array(baths).fill("Bathroom"),
    ...(office ? ["Office"] : []),
  ];
  for (const flip of [false, true]) {
    for (const vertical of [false, true]) {
      const span = vertical ? h : w,
        depth = vertical ? w : h;
      for (const rows of [1, 2]) {
        if (depth < rows * 3.1 + 3.3) continue;
        const groups =
          rows === 1
            ? [program]
            : [
                program.slice(0, Math.ceil(program.length / 2)),
                program.slice(Math.ceil(program.length / 2)),
              ];
        const thickness = Math.min(5, depth * (rows === 1 ? 0.44 : 0.3));
        const spaces: {
          purpose: string;
          x: number;
          y: number;
          width: number;
          depth: number;
        }[] = [];
        function add(
          purpose: string,
          x: number,
          y: number,
          width: number,
          depth: number,
        ) {
          spaces.push(
            vertical
              ? { purpose, x: y, y: x, width: depth, depth: width }
              : { purpose, x, y, width, depth },
          );
        }
        add("Living", 0, thickness, span, depth - rows * thickness);
        for (const [i, group] of groups.entries()) {
          const bath = group.filter((p) => p === "Bathroom").length;
          const small =
            bath === group.length
              ? span / bath
              : bath
                ? Math.min(2.4, (span - (group.length - bath) * 2.72) / bath)
                : 0;
          const big = (span - bath * small) / Math.max(1, group.length - bath);
          let x = 0;
          for (const purpose of flip ? [...group].reverse() : group) {
            const size = purpose === "Bathroom" ? small : big;
            add(purpose, x, i === 0 ? 0 : depth - thickness, size, thickness);
            x += size;
          }
        }
        if (flip && groups.every((g) => g.every((p) => p === g[0]))) continue;
        try {
          plans.push(buildLayout(input, spaces, beds, baths, office));
        } catch {
          continue;
        }
        if (plans.length === 3) return plans;
      }
    }
  }
  return plans;
}
