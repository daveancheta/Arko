import type { Plan, Rect } from "./plan";
import { extents } from "./architecture.ts";
import { editWalls, wallRects } from "./measured.ts";
import {
  dimensions,
  inPool,
  isConnection,
  item,
  opening,
  sizes,
  type Item,
  type Kind,
} from "./objects.ts";
import {
  area,
  detectRooms,
  footprint,
  overlap,
  pad,
  purposes,
  type Purpose,
  type Room,
} from "./rooms.ts";
import { furnishRoom } from "./furnish.ts";
import { measureLevel } from "./structure.ts";
import { frontPorch, yardPlacement } from "./yard.ts";

export type FloorInput = {
  plan: Plan;
  width: number;
  height: number;
  below?: Plan;
  multiple: boolean;
};
export function describeFloor({ plan, width, height, below }: FloorInput) {
  const { rooms } = detectRooms(plan, width, height, below);
  return JSON.stringify({
    metres: [width, +((plan.h * width) / plan.w).toFixed(2)],
    rooms: rooms.map((r, i) => ({
      id: i + 1,
      use: r.purpose,
      box: r.box.map((n) => +n.toFixed(1)),
      items: [...new Set(r.existing.map((o) => o.kind))],
    })),
    outdoors: [
      ...new Set(plan.items?.filter((o) => o.outdoor).map((o) => o.kind)),
    ],
  });
}

function integer(value: unknown, max: number, min = 1) {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    throw new Error(
      "That room or quantity isn’t available. Try a smaller change.",
    );
  return value;
}

function toGrid(o: Item, unit: number) {
  return { ...o, x: o.x / unit, y: o.y / unit };
}

// Private rooms open directly onto a shared living and kitchen space.
// Keep the original lot, yard objects and entry alignment on a redesign.
function layout(input: FloorInput, beds: number, baths: number): Plan {
  const { plan, width, height, multiple } = input;
  if (multiple || plan.items?.some(isConnection))
    throw new Error(
      "Whole-house layouts need a single floor. You can still edit individual rooms.",
    );
  const unit = width / plan.w;
  const [x, y, w, h] = extents(wallRects(plan), [0, 0, plan.w, plan.h]).map(
    (n) => n * unit,
  );
  const bathWidth = Math.min(2.4, (w - 2.72 * beds) / baths);
  const bedWidth = (w - baths * bathWidth) / beds;
  if (
    bedWidth < 2.72 ||
    bathWidth < 1.65 ||
    w < 6 ||
    h < 6.5 ||
    w > 36 ||
    h > 24
  )
    throw new Error(
      "That layout needs a different footprint. Try fewer rooms or resize the plan.",
    );
  const t = 0.16,
    split = Math.min(5, h * 0.46);
  const walls: Rect[] = [
    [0, 0, w, t],
    [0, h - t, w, t],
    [0, t, t, h - 2 * t],
    [w - t, t, t, h - 2 * t],
    [t, split, w - 2 * t, t],
  ];
  const items = plan.items?.filter((o) => o.outdoor) ?? [];
  function place(kind: Kind, u: number, v: number) {
    items.push(item(kind, (u + x) / unit, (v + y) / unit));
  }
  for (let i = 0; i < beds + baths; i++) {
    const bed = i < beds,
      span = bed ? bedWidth : bathWidth;
    const start = bed ? i * bedWidth : beds * bedWidth + (i - beds) * bathWidth;
    if (i) walls.push([start - t / 2, t, t, split - t]);
    place("Door", start + span * 0.5, split + t / 2);
    place(bed ? "Window" : "High window", start + span * 0.5, t / 2);
  }
  const entry = plan.items?.find(
    (o) =>
      o.kind === "Door" &&
      o.turn % 2 === 0 &&
      Math.abs(o.y * unit - y - h) < 0.3,
  );
  const front = entry
    ? Math.max(1, Math.min(w - 1, entry.x * unit - x))
    : w * 0.65;
  place("Door", front, h - t / 2);
  place("Window", front > w / 2 ? w * 0.22 : w * 0.78, h - t / 2);
  const next = editWalls(
    {
      w: plan.w,
      h: plan.h,
      pixels: new Uint8Array(plan.w * plan.h),
      items,
      yard: plan.yard,
    },
    walls.map(([u, v, a, b]) => [
      (x + u) / unit,
      (y + v) / unit,
      a / unit,
      b / unit,
    ]),
  );
  const { rooms } = detectRooms(next, width, height);
  if (rooms.length !== beds + baths + 1)
    throw new Error(
      "The rooms couldn’t be enclosed. Try a different room count.",
    );
  for (const room of rooms) {
    const [u, v] = room.box;
    const uses: Purpose[] =
      v > y + split
        ? ["Kitchen & dining", "Living"]
        : u < x + beds * bedWidth
          ? ["Bedroom"]
          : ["Bathroom"];
    for (const use of uses) {
      const added = furnishRoom(room, use);
      items.push(...added.map((o) => toGrid(o, unit)));
      room.existing.push(...added);
    }
  }
  return next;
}

const yardKinds = new Set<Kind>([
  "Car",
  "SUV",
  "Tree",
  "Hedge",
  "Bench",
  "Planter",
  "Pool",
  "Pergola",
  "Path light",
  "Patio table",
  "Sun lounger",
  "In-pool lounger",
  "Poolside daybed",
  "Lounger",
]);
const directions = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
  center: [0, 0],
};
const inside = (r: Room, rect: Rect) =>
  r.runs.reduce((sum, run) => sum + overlap(run, rect), 0) >= area(rect) - 1e-6;

// Small language models sometimes omit a room ID or select an arbitrary
// room of the requested type. Prefer explicit, unambiguous source rooms.
function requestedRoom(text: string, rooms: Room[]) {
  const ids = [...text.matchAll(/\broom\s*#?\s*(\d+)\b/gi)];
  if (ids.length === 1) return integer(Number(ids[0][1]), rooms.length);
  const name = text
    .match(
      /\b(?:in|into|to|from|inside|turn|convert|change|make|furnish|redesign)\s+(?:the |my )?(bedroom|bathroom|kitchen|living room|dining room|office)\b/i,
    )?.[1]
    .toLowerCase();
  if (!name) return;
  const matches = rooms
    .map((r, i) => ({ id: i + 1, use: r.purpose.toLowerCase() }))
    .filter((r) => r.use.includes(name.replace(" room", "")));
  if (matches.length > 1)
    throw new Error("Several rooms match. Use a room number from the plan.");
  if (!matches.length)
    throw new Error(
      "I couldn’t identify that room. Use its number on the plan.",
    );
  return matches[0].id;
}

export function propose(input: FloorInput, edits: unknown, prompt = "") {
  if (!Array.isArray(edits) || edits.length > 8)
    throw new Error("Invalid proposal. Try a shorter request.");
  const numbers = [...prompt.matchAll(/\broom\s*#?\s*(\d+)\b/gi)];
  const singleRoom = numbers.length === 1 ? Number(numbers[0][1]) : undefined;
  const computerOffice =
    /\b(developer|programmer|coding|software|computer|workstations?)\b/i.test(
      prompt,
    ) && /\boffice\b/i.test(prompt);
  const wantsConversion =
    /\b(?:make|turn|convert|change|transform|redesign)\b[^.!?]*\broom\s*#?\s*\d+\s+(?:(?:look|feel)\s+)?(?:(?:like|into|to|as)\s+)?(?:an?\s+)?(?:\w+\s+){0,3}office\b/i.test(
      prompt,
    ) && !/\b(?:not|never|keep|without|don['’]t)\b/i.test(prompt);
  // A numbered office conversion owns the desk groups. Small models may
  // expand it into redundant removals and disconnected floor-level PCs.
  const steps =
    singleRoom && computerOffice && wantsConversion
      ? [
          { action: "convert", room: singleRoom, purpose: "Office" },
          ...edits.filter(
            (e) =>
              e?.action === "add" &&
              ![
                "Desk",
                "Computer",
                "Office chair",
                "Dining table",
                "Chair",
                "Bookshelf",
                "Rug",
                "Plant",
              ].includes(e.kind),
          ),
        ]
      : edits;
  if (!steps.length)
    throw new Error(
      "Try a room number, a furniture change, or a new layout with bedroom and bathroom counts.",
    );
  let plan = input.plan;
  const { width, height, below } = input,
    changes: string[] = [];
  const cleared = new Set<string>();
  for (const edit of steps) {
    if (!edit || typeof edit !== "object") throw new Error("Invalid edit.");
    const { action, kind, purpose } = edit;
    if (action === "layout") {
      if (/\broom\s*#?\s*\d+/i.test(prompt))
        throw new Error(
          "Request a change to that room without replacing the floor.",
        );
      if (steps.length !== 1)
        throw new Error(
          "Request a new layout on its own, then edit individual rooms.",
        );
      const beds = integer(edit.bedrooms, 4),
        baths = integer(edit.bathrooms ?? 1, 2);
      plan = layout(input, beds, baths);
      changes.push(
        `Replace this floor’s walls, openings and indoor furniture with a new layout (${beds} bedroom${beds === 1 ? "" : "s"}, ${baths} bathroom${baths === 1 ? "" : "s"}). Keep the yard.`,
      );
      continue;
    }
    const { unit, rooms } = detectRooms(plan, width, height, below);
    let items = [...(plan.items ?? [])];
    const explicit =
      singleRoom ??
      (steps.length === 1 ? requestedRoom(prompt, rooms) : undefined);
    if (explicit === 0) throw new Error("Room numbers start at 1.");
    const id = integer(explicit ?? edit.room ?? 0, rooms.length, 0);
    const room = rooms[id - 1];
    const metres = (o: Item) => ({ ...o, x: o.x * unit, y: o.y * unit });
    const belongs = (o: Item, r: Room) => inside(r, footprint(metres(o)));
    const editable = (o: Item) =>
      !opening(o) &&
      !isConnection(o) &&
      ![
        "Column",
        "Round column",
        "Beam",
        "Railing",
        "Timber screen",
        "Limestone panel",
      ].includes(o.kind);
    if (action === "convert" || action === "furnish") {
      if (
        action === "convert" &&
        (!room ||
          !purposes.includes(purpose) ||
          ["Keep as is", "Hallway"].includes(purpose))
      )
        throw new Error("Specify an existing room and its new use.");
      for (const target of room ? [room] : rooms) {
        const replace = action === "convert";
        const use = replace ? purpose : target.purpose;
        const existing = replace
          ? target.existing.filter(
              (o) => !editable(o) || o.outdoor || !inside(target, footprint(o)),
            )
          : target.existing;
        const workstations =
          replace && use === "Office" && computerOffice
            ? /\b(?:tables|desks|workstations|computers)\b/i.test(prompt)
              ? 2
              : 1
            : 0;
        const added = furnishRoom({ ...target, existing }, use, workstations);
        const desks = added.filter((o) => o.workstation).length;
        if (workstations && !desks)
          throw new Error(
            "There isn’t space for a computer desk and chair in this room.",
          );
        if (!added.length) continue;
        const before = items.length;
        if (replace)
          items = items.filter((o) => {
            if (o.outdoor || !editable(o) || !belongs(o, target)) return true;
            cleared.add(id + "/" + o.kind);
            return false;
          });
        changes.push(
          `Room ${rooms.indexOf(target) + 1} · ${use}${desks ? " with " + desks + " computer desk" + (desks === 1 ? "" : "s") : ""} · add ${added.length} items${replace ? ", remove " + (before - items.length) : ""}`,
        );
        items.push(...added.map((o) => toGrid(o, unit)));
      }
    } else {
      if (
        !["add", "remove", "move", "rotate"].includes(action) ||
        typeof kind !== "string" ||
        !Object.hasOwn(sizes, kind) ||
        !editable(item(kind as Kind, 0, 0))
      )
        throw new Error("Choose a supported furniture or garden object.");
      const count = integer(edit.count ?? 1, 8);
      if (action === "remove" && cleared.has(id + "/" + kind)) continue;
      const selected = items
        .filter((o) => o.kind === kind && (!room || belongs(o, room)))
        .slice(0, count);
      if (action !== "add" && selected.length < count)
        throw new Error(`Couldn’t find ${count} × ${kind} there.`);
      const level = measureLevel(plan, width, height, below);
      const porch = frontPorch(level, height);
      const direction = edit.direction ?? "center";
      if (!Object.hasOwn(directions, direction))
        throw new Error("Choose left, right, up or down.");
      const [dx, dy] = directions[direction as keyof typeof directions];
      for (let n = 0; n < count; n++) {
        const old = action === "add" ? undefined : selected[n];
        if (old) items = items.filter((o) => o !== old);
        if (action === "remove") continue;
        const outdoor = old ? old.outdoor : yardKinds.has(kind as Kind);
        if (outdoor && below)
          throw new Error("Place garden objects on the ground floor.");
        const fits = (o: Item) => {
          const rect = footprint(metres(o));
          if (outdoor) {
            if (yardPlacement(plan, level, o, porch)) return false;
          } else if (
            !(room ? [room] : rooms).some(
              (r) =>
                inside(r, pad(rect, 0.025)) &&
                !r.doors.some((d) => overlap(rect, d)),
            )
          )
            return false;
          return !items.some(
            (p) =>
              !opening(p) &&
              p.kind !== "Rug" &&
              !(
                kind === "In-pool lounger" &&
                p.kind === "Pool" &&
                inPool(o, [p], unit)
              ) &&
              overlap(rect, footprint(metres(p))) > 1e-6,
          );
        };
        let candidate: Item | undefined;
        if (old) {
          if (action === "rotate")
            candidate = { ...old, turn: (old.turn + 1) % 4 };
          else {
            const distance = edit.metres ?? 1;
            if (
              (!dx && !dy) ||
              typeof distance !== "number" ||
              !Number.isFinite(distance) ||
              distance <= 0 ||
              distance > 30
            )
              throw new Error("Give a direction and distance in metres.");
            candidate = {
              ...old,
              x: old.x + (dx * distance) / unit,
              y: old.y + (dy * distance) / unit,
            };
          }
        } else {
          const pool =
            kind === "In-pool lounger" && items.find((o) => o.kind === "Pool");
          const box: Rect = pool
            ? footprint(metres(pool))
            : outdoor
              ? [0, 0, width, plan.h * unit]
              : (room?.box ??
                rooms.slice().sort((a, b) => b.area - a.area)[0]?.box);
          if (!box) throw new Error("Create an enclosed room first.");
          const [x, y, w, d] = box;
          const [a, b] = dimensions(item(kind as Kind, 0, 0));
          const sx = Math.max(0.15, w / 48),
            sy = Math.max(0.15, d / 48);
          let best = Infinity;
          for (let u = a / 2 + 0.06; u < w - a / 2; u += sx)
            for (let v = b / 2 + 0.06; v < d - b / 2; v += sy) {
              const score = Math.hypot(
                u - (w * (1 + dx)) / 2,
                v - (d * (1 + dy)) / 2,
              );
              if (score >= best) continue;
              const o = {
                ...item(kind as Kind, (x + u) / unit, (y + v) / unit),
                outdoor,
              };
              if (fits(o)) {
                candidate = o;
                best = score;
              }
            }
        }
        if (!candidate || !fits(candidate))
          throw new Error(
            `No clear space for ${kind} there. Try a different room or position.`,
          );
        items.push(candidate);
      }
      changes.push(
        `${action} ${count} × ${kind}${id ? " in room " + id : ""}${action === "move" ? " " + (edit.metres ?? 1) + " m " + direction : ""}`,
      );
    }
    plan = { ...plan, items };
  }
  if (!changes.length)
    throw new Error(
      "No furniture fits this change. Try another room or a different request.",
    );
  return { plan, changes };
}
