import { extents, region } from "./architecture.ts";
import { dimensions, item, sizes, type Item, type Kind } from "./objects.ts";
import type { Rect } from "./plan";
import {
  area,
  centered,
  components,
  footprint,
  overlap,
  pad,
  type Purpose,
  type Room,
} from "./rooms.ts";

type Frame = Pick<Item, "x" | "y" | "turn">;
function offset({ x, y, turn }: Frame, u: number, v: number): Frame {
  return {
    x: x + [u, -v, -u, v][turn],
    y: y + [v, u, -v, -u][turn],
    turn,
  };
}
function at(origin: Frame, local: Item): Item {
  return {
    ...local,
    ...offset(origin, local.x, local.y),
    turn: (origin.turn + local.turn) % 4,
  };
}
function sized(kind: Kind, w: number, d: number, y = 0): Item {
  return { ...item(kind, 0, y), span: [w, d] };
}
function front(o: Item, depth: number, width: number, reverse = false) {
  const y = (dimensions(o)[1] + depth) / 2;
  return centered(offset(o, 0, reverse ? -y : y), width, depth);
}
function approach(o: Item) {
  switch (o.kind) {
    case "Wardrobe":
    case "Dresser":
    case "Fridge":
    case "Counter":
    case "Sink":
    case "Stove":
    case "Dishwasher":
    case "Shower":
    case "Toilet":
    case "Vanity":
    case "Bath":
    case "Bookshelf":
      return front(o, 0.71, Math.min(dimensions(o)[0], 0.7));
    case "Office chair":
    case "Chair":
    case "Stool":
      return front(o, 0.72, 0.52, true);
    case "Bed":
    case "Sofa":
    case "Armchair":
      return pad(footprint(o), 0.65);
  }
}

// Erode the walkable floor by half a passage on each side. A continuous
// path for the remaining centreline leaves at least 76 cm of clear width.
// This operates on the room's edges, independent of plot size or pixel scale.
function circulation(room: Room) {
  const radius = 0.38;
  const inside = region(
    [pad(room.box, -radius)],
    region([room.box], room.runs).map((r) => pad(r, radius)),
  );
  function paths(objects: Item[]) {
    const obstacles = objects
      .filter((o) => o.kind !== "Rug")
      .map((o) => pad(footprint(o), radius));
    return components(region(inside, obstacles));
  }
  const meets = (group: Rect[], r: Rect) =>
    group.some((s) => overlap(s, r) > 1e-6);
  const old = paths(room.existing);
  const targets = room.existing
    .map(approach)
    .filter((r): r is Rect => !!r && old.some((g) => meets(g, r)));
  return (added: Item[]) => {
    const required = [...room.doors, ...targets];
    for (const o of added) {
      const target = approach(o);
      if (target) required.push(target);
    }
    return paths([...room.existing, ...added]).some((group) =>
      required.every((r) => meets(group, r)),
    );
  };
}

const heights: Partial<Record<Kind, number>> = {
  Rug: 0.02,
  Plant: 1.32,
  Desk: 0.91,
  "Coffee table": 0.48,
  Sofa: 0.94,
  Bed: 1.02,
  Counter: 1.11,
  Sink: 1.23,
  Toilet: 0.84,
};

// Enumerate wall faces, longest first. Each local group faces into the
// room. An L-shaped floor can offer several valid spans on the same axis.
function anchors(room: Room) {
  const sides: (Frame & { length: number })[] = [];
  for (const [x, y, w, d] of room.runs) {
    sides.push(
      { x: x + w / 2, y, turn: 0, length: w },
      { x: x + w, y: y + d / 2, turn: 1, length: d },
      { x: x + w / 2, y: y + d, turn: 2, length: w },
      { x, y: y + d / 2, turn: 3, length: d },
    );
  }
  return sides
    .filter((s) => s.length >= 0.4)
    .sort((a, b) => b.length - a.length);
}

function offsets(half: number, corner: boolean) {
  if (half < 0) return [];
  const list = corner ? [-half, half, 0] : [0];
  for (let n = 1; n <= Math.min(24, Math.floor(half / 0.2)); n++)
    list.push(-0.2 * n, 0.2 * n);
  if (!corner && half > 0) list.push(-half, half);
  return list;
}

function clearance(o: Item) {
  const r = footprint(o);
  if (o.kind === "Toilet")
    return o.turn % 2 ? pad(r, 0, 0.17) : pad(r, 0.17, 0);
  return pad(r, 0.015);
}

export function furnishRoom(
  room: Room,
  purpose: Purpose = room.purpose,
  workstations = 0,
): Item[] {
  if (purpose === "Keep as is" || purpose === "Hallway") return [];
  const added: Item[] = [];
  const all = () => [...room.existing, ...added];
  const find = (kind: Kind) => all().find((o) => o.kind === kind);
  const connected = circulation(room);
  const sides = anchors(room);
  const within = (r: Rect) =>
    room.runs.reduce((n, s) => n + overlap(s, r), 0) >= area(r) - 1e-6;
  function place(group: Item[]) {
    const solid = group.some((o) => o.kind !== "Rug");
    const occupied = all();
    for (const o of group) {
      const r = footprint(o);
      if (
        !within(pad(r, 0.025)) ||
        room.doors.some((d) => overlap(r, d) > 1e-6)
      )
        return false;
      if (
        room.windows.some(
          ({ rect, sill }) =>
            sill < (heights[o.kind] ?? 2.2) + 0.04 && overlap(r, rect) > 1e-6,
        )
      )
        return false;
      const space = clearance(o);
      if (o.kind === "Toilet" && !within(space)) return false;
      for (const other of occupied) {
        if (
          (other.kind === "Rug") !== (o.kind === "Rug") &&
          ![
            "Stairs",
            "Ladder",
            "Elevator",
            "Column",
            "Round column",
            "Railing",
          ].includes(other.kind)
        )
          continue;
        if (
          overlap(space, footprint(other)) > 1e-6 ||
          overlap(r, clearance(other)) > 1e-6
        )
          return false;
      }
      occupied.push(o);
    }
    if (solid && !connected([...added, ...group])) return false;
    added.push(...group);
    return true;
  }

  function alongWall(group: Item[], corner = false, facing?: Item) {
    const [left, , width] = extents(group.map(footprint), [0, 0, 0, 0]);
    for (const side of sides) {
      if (facing && (side.turn + 2) % 4 !== facing.turn) continue;
      const slack = (side.length - width) / 2 - 0.055;
      const shifts = offsets(slack, corner);
      if (group[0].kind === "Plant") shifts.splice(2);
      if (facing && slack >= 0) {
        const delta = [
          facing.x - side.x,
          facing.y - side.y,
          side.x - facing.x,
          side.y - facing.y,
        ][side.turn];
        shifts.unshift(Math.max(-slack, Math.min(slack, delta)));
      }
      for (const shift of shifts) {
        const origin = offset(side, shift - left - width / 2, 0.045);
        const backing = centered(offset(side, shift, -0.01), width, 0.02);
        if (
          room.walls.reduce((n, r) => n + overlap(backing, r), 0) <
          area(backing) - 1e-6
        )
          continue;
        const items = group.map((o) => at(origin, o));
        if (
          facing &&
          Math.abs(
            side.turn % 2 ? items[0].y - facing.y : items[0].x - facing.x,
          ) > 0.55
        )
          continue;
        if (place(items)) return true;
      }
    }
    return false;
  }

  function against(kind: Kind, corner = false, facing?: Item) {
    return (
      !find(kind) &&
      alongWall([item(kind, 0, sizes[kind][1] / 2)], corner, facing)
    );
  }
  function rug(anchor: Item, y: number, w: number, d: number) {
    if (!find("Rug")) place([at(anchor, sized("Rug", w, d, y))]);
  }
  function dining() {
    function seating(table: Item) {
      const [width, depth] = dimensions(table);
      const seats = width >= 1.3 ? [-width * 0.26, width * 0.26] : [0];
      return seats.flatMap((x) =>
        [-1, 1].map((f) =>
          at(table, item("Chair", x, f * (depth / 2 + 0.31), f > 0 ? 2 : 0)),
        ),
      );
    }
    let table = find("Dining table");
    if (table && !find("Chair")) {
      for (const seat of seating(table)) place([seat]);
    }
    if (!table) {
      const centres = room.runs.slice().sort((a, b) => area(b) - area(a));
      search: for (const [x, y, w, d] of centres) {
        for (const turn of [0, 1]) {
          for (const dx of offsets((w - 1.85) / 2, false)) {
            for (const dy of offsets((d - 1.85) / 2, false)) {
              const t = item(
                "Dining table",
                x + w / 2 + dx,
                y + d / 2 + dy,
                turn,
              );
              if (place([t, ...seating(t)])) {
                table = t;
                break search;
              }
            }
          }
        }
      }
    }
    if (table) rug(table, 0, 2.65, 2.45);
    return !!table;
  }
  function kitchen() {
    const run: Kind[] = ["Fridge", "Counter", "Stove", "Counter", "Sink"];
    if (!run.some(find)) {
      for (const prep of [0.9, 0.6, 0.45, 0.35]) {
        let x = 0;
        const line = run.map((kind) => {
          const [w, d] = kind === "Counter" ? [prep, 0.65] : sizes[kind];
          const o = sized(kind, w, d, d / 2);
          o.x = x + w / 2;
          x += w + 0.016;
          return o;
        });
        if (alongWall(line)) return true;
      }
    }
    against("Sink", true);
    if (!find("Oven")) against("Stove", true);
    if (!find("Counter") && !against("Counter", true))
      alongWall([sized("Counter", 0.6, 0.65, 0.325)], true);
    against("Fridge", true);
    return !!find("Sink");
  }
  switch (purpose) {
    case "Bedroom": {
      if (!find("Bed")) {
        const bed = item("Bed", 0, 1.05);
        const pair = [
          item("Nightstand", -1.15, 0.27),
          bed,
          item("Nightstand", 1.15, 0.27),
        ];
        if (find("Nightstand") || !alongWall(pair)) {
          if (!alongWall([bed])) alongWall([sized("Bed", 1, 2, 1)]);
        }
      }
      const bed = find("Bed");
      if (!bed) return [];
      const [w, d] = dimensions(bed);
      if (!find("Nightstand")) {
        for (const sign of [-1, 1])
          place([
            at(bed, item("Nightstand", sign * (w / 2 + 0.325), 0.27 - d / 2)),
          ]);
      }
      against("Wardrobe", true);
      rug(bed, 0.61, w + 1.08, 1.88);
      break;
    }
    case "Living": {
      if (!find("Sofa")) {
        if (find("Coffee table")) against("Sofa");
        else if (
          !alongWall([item("Sofa", 0, 0.46), item("Coffee table", 0, 1.64)])
        )
          against("Sofa");
      }
      const sofa = find("Sofa");
      if (!sofa) return [];
      if (!find("Coffee table"))
        place([
          at(sofa, item("Coffee table", 0, dimensions(sofa)[1] / 2 + 0.72)),
        ]);
      if (!find("Television")) against("TV console", false, sofa);
      rug(sofa, 1.06, 2.8, 1.95);
      if (room.area >= 19 && !find("Armchair")) {
        for (const sign of [1, -1]) {
          if (
            place([
              at(
                sofa,
                item(
                  "Armchair",
                  sign * (dimensions(sofa)[0] / 2 + 0.56),
                  1.22,
                  sign === 1 ? 1 : 3,
                ),
              ),
            ])
          )
            break;
        }
      }
      if (!find("Floor lamp")) {
        for (const sign of [-1, 1]) {
          if (
            place([
              at(
                sofa,
                item(
                  "Floor lamp",
                  sign * (dimensions(sofa)[0] / 2 + 0.32),
                  -0.12,
                ),
              ),
            ])
          )
            break;
        }
      }
      break;
    }
    case "Dining":
      if (!dining()) return [];
      break;
    case "Kitchen":
    case "Kitchen & dining":
      if (!kitchen()) return [];
      if (purpose === "Kitchen & dining") dining();
      break;
    case "Bathroom": {
      if (!find("Bath")) against("Shower", true);
      against("Toilet");
      if (!find("Sink") && !find("Vanity") && !against("Vanity", true))
        alongWall([sized("Vanity", 0.78, 0.5, 0.25)], true);
      const vanity = find("Vanity");
      if (vanity)
        rug(
          vanity,
          dimensions(vanity)[1] / 2 + 0.37,
          Math.min(1.05, dimensions(vanity)[0]),
          0.58,
        );
      break;
    }
    case "Office": {
      if (workstations) {
        for (let i = 0; i < workstations; i++) {
          if (
            !alongWall(
              [
                { ...item("Desk", 0, 0.325), workstation: true },
                item("Office chair", 0, 1.06, 2),
              ],
              workstations > 1,
            )
          )
            break;
        }
      } else if (!find("Desk")) {
        if (find("Office chair")) against("Desk");
        else
          alongWall([item("Desk", 0, 0.325), item("Office chair", 0, 1.06, 2)]);
      }
      const desk = find("Desk");
      if (!desk) return [];
      if (!find("Office chair"))
        place([
          at(desk, item("Office chair", 0, dimensions(desk)[1] / 2 + 0.42, 2)),
        ]);
      against("Bookshelf", true);
      rug(desk, 0.9, 1.95, 1.6);
      break;
    }
  }
  if (room.area >= 7 && !find("Plant")) against("Plant", true);
  return added;
}
