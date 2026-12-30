import type { Plan, Rect } from "./plan";
import { fitOpening } from "./architecture.ts";
import { wallRects } from "./measured.ts";

export const sizes = {
  Door: [0.94, 0.22],
  Window: [1.65, 0.22],
  "High window": [1.84, 0.22],
  "Glass wall": [2.38, 0.22],
  "Timber screen": [1.5, 0.15],
  "Limestone panel": [0.84, 0.14],
  Sofa: [2.3, 0.92],
  Armchair: [0.86, 0.82],
  Bed: [1.65, 2.1],
  Cabinet: [0.8, 0.6],
  Wardrobe: [1.8, 0.6],
  Nightstand: [0.5, 0.46],
  "Dining table": [1.7, 0.9],
  Chair: [0.47, 0.5],
  "Coffee table": [1.1, 0.6],
  Desk: [1.45, 0.65],
  "TV console": [1.8, 0.42],
  Bookshelf: [1, 0.36],
  Counter: [1.8, 0.65],
  Sink: [0.9, 0.65],
  Vanity: [1.32, 0.54],
  Stove: [0.65, 0.65],
  Fridge: [0.82, 0.74],
  Island: [2, 1],
  Toilet: [0.44, 0.72],
  Bath: [1.7, 0.78],
  Shower: [0.95, 0.95],
  Washer: [0.64, 0.65],
  Plant: [0.55, 0.55],
  Rug: [2.8, 1.95],
  Stairs: [1, 4.8],
  Ladder: [0.8, 0.9],
  Elevator: [1.8, 1.9],
  Car: [1.85, 4.5],
  SUV: [1.96, 4.85],
  "Parking bay": [2.6, 5.2],
  Column: [0.38, 0.38],
  "Round column": [0.4, 0.4],
  Beam: [3, 0.24],
  Railing: [2, 0.09],
  Fence: [2, 0.12],
  Gate: [3.2, 0.13],
  Tree: [2.6, 2.6],
  Hedge: [2, 0.65],
  Bench: [1.6, 0.58],
  Planter: [1.2, 0.48],
  Pool: [3, 5],
  Pergola: [3, 3],
  "Patio table": [1.1, 1.1],
  "Path light": [0.18, 0.18],
  Lounger: [0.76, 1.95],
  "Sun lounger": [0.74, 2],
  "Chaise lounge": [0.88, 1.82],
  "In-pool lounger": [0.68, 1.78],
  "Poolside daybed": [1.9, 2.04],
  "Floor lamp": [0.45, 0.45],
  Television: [1.35, 0.3],
  Ottoman: [0.68, 0.68],
  Stool: [0.42, 0.42],
  Dresser: [1.3, 0.5],
  "Office chair": [0.65, 0.65],
  Computer: [0.62, 0.38],
  Oven: [0.6, 0.62],
  Dishwasher: [0.6, 0.62],
};
export type Kind = keyof typeof sizes;
export const poolSeats = ["Sun lounger", "Chaise lounge", "In-pool lounger", "Poolside daybed"] as const satisfies readonly Kind[];
export type PoolSeat = (typeof poolSeats)[number];
export const isPoolSeat = (kind:Kind): kind is PoolSeat => poolSeats.some(k=>k===kind);
export const poolWater = {width:0.91,depth:0.945, height:0.156};
export const connections = ["Stairs", "Ladder", "Elevator"] as const;
// Fraction of the elevator depth reserved for doors and trim on local +Z.
export const elevatorRecess = 0.03;
export type Connection = (typeof connections)[number];
export const isConnection = (o: Item): o is Item & { kind: Connection } =>
  connections.some((kind) => kind === o.kind);
export type Item = {
  outdoor?: boolean;
  workstation?: boolean;
  confidence?: number;
  swing?: number;
  hinge?: number;
  head?: number;
  sill?: number;
  span?: [number, number];
  kind: Kind;
  x: number;
  y: number;
  turn: number;
  scale: number;
};
export const item = (
  kind: Kind,
  x: number,
  y: number,
  turn = 0,
  scale = 1,
): Item => ({ kind, x, y, turn, scale });
export const isWindow = (k: Kind) =>
  k === "Window" || k === "High window" || k === "Glass wall";
export const opening = (o: Item) => o.kind === "Door" || isWindow(o.kind);
// Elevations from the finished floor to the outer edges of the frame, in metres.
export function openingHeights(o: Item, height: number) {
  const defaultSill =
    o.kind === "Window" ? 0.9 : o.kind === "High window" ? 1.6 : 0;
  const defaultHead = o.kind === "Glass wall" ? 2.4 : 2.1;
  const clearance = Math.min(0.1, height);
  const requestedSill = o.kind === "Door" ? 0 : (o.sill ?? defaultSill);
  const head = Math.min(
    height,
    Math.max(
      clearance,
      o.head ?? Math.max(defaultHead, requestedSill + clearance),
    ),
  );
  const sill = Math.max(0, Math.min(requestedSill, head - clearance));
  return { sill, head };
}
export function dimensions(o: Item) {
  const [w, d] = o.span ?? sizes[o.kind];
  return [w * o.scale, opening(o) ? d : d * o.scale];
}

// Test the wet area, excluding the coping. Both footprints can rotate and
// can be resized independently. Re-evaluate after every edit to either one.
export function inPool(seat: Item, items: Item[], unit: number) {
  if (seat.kind !== "In-pool lounger") return false;
  const [w,d] = dimensions(seat);
  const [sx,sz] = seat.turn%2 ? [d,w] : [w,d];
  return items.some(pool=>{
    if(pool.kind!=="Pool") return false;
    const [a,b]=dimensions(pool);
    const width=a*poolWater.width, depth=b*poolWater.depth;
    const [px,pz]=pool.turn%2 ? [depth,width] : [width,depth];
    return Math.abs(seat.x-pool.x)*unit*2+sx<=px+1e-6 &&
      Math.abs(seat.y-pool.y)*unit*2+sz<=pz+1e-6;
  });
}
export function bounds(o: Item, unit: number): Rect {
  const [a, b] = dimensions(o).map((n) => Math.max(1, Math.round(n / unit)));
  const [w, h] = o.turn % 2 ? [b, a] : [a, b];
  return [Math.round(o.x - w / 2), Math.round(o.y - h / 2), w, h];
}
// Find the nearest aligned stroke. Inspect the middle of the opening so
// perpendicular walls at either jamb cannot inflate its thickness.
function wallBand(plan: Plan, o: Item, unit: number, vertical: boolean) {
  const { pixels, w, h } = plan;
  const across = vertical ? o.x : o.y,
    along = vertical ? o.y : o.x;
  const limit = vertical ? w : h;
  const half = Math.max(2, Math.round((dimensions(o)[0] * 0.32) / unit));
  const radius = Math.max(4, Math.min(24, Math.ceil(0.4 / unit)));
  const lo = Math.max(0, Math.floor(along) - half);
  const hi = Math.min(vertical ? h : w, Math.ceil(along) + half);
  const bands: { first: number; last: number; score: number }[] = [];
  for (
    let i = Math.max(0, Math.floor(across) - radius);
    i < Math.min(limit, across + radius);
    i++
  ) {
    let hits = 0;
    for (let j = lo; j < hi; j++)
      hits += pixels[vertical ? j * w + i : i * w + j];
    if (hits < (hi - lo) * 0.52) continue;
    const score = hits / (hi - lo) - Math.abs(i + 0.5 - across) * unit;
    const prev = bands.at(-1);
    if (prev && prev.last === i) {
      prev.last = i + 1;
      prev.score = Math.max(score, prev.score);
    } else bands.push({ first: i, last: i + 1, score });
  }
  return bands.sort((a, b) => b.score - a.score)[0];
}

export function snap(plan: Plan, o: Item, unit: number): Item {
  if (!opening(o)) return o;
  const walls = wallRects(plan);
  const length = dimensions(o)[0] / unit;
  const h = fitOpening(walls, o.x, o.y, length, false, unit),
    v = fitOpening(walls, o.x, o.y, length, true, unit);
  if (!h && !v) return o;
  if (
    v &&
    (!h ||
      (v.supported !== h.supported ? v.supported : v.distance < h.distance))
  )
    return { ...o, turn: o.turn % 2 ? o.turn : 1, x: v.center };
  return h ? { ...o, turn: o.turn % 2 ? 0 : o.turn, y: h.center } : o;
}

export function aperture(plan: Plan, o: Item, unit: number): Rect {
  const rect = bounds(o, unit);
  const vertical = o.turn % 2 === 1;
  const band = wallBand(plan, o, unit, vertical);
  if (band) {
    const axis = vertical ? 0 : 1;
    rect[axis] = band.first;
    rect[axis + 2] = band.last - band.first;
  }
  return rect;
}
export function furnished(p: Plan): Plan {
  return {
    ...p,
    items: [
      item("Rug", 73, 80),
      item("Bed", 73, 49),
      item("Nightstand", 31, 24),
      item("Nightstand", 115, 24),
      item("Wardrobe", 52, 165, 2),
      item("Plant", 128, 160),
      item("Dresser", 134, 48, 1),
      // Keep the wet fixtures together and leave the doorway clear.
      item("Bath", 40, 201),
      item("Plant", 82, 196, 0, 0.8),
      item("Shower", 26, 274, 3, 1.14),
      item("Toilet", 67, 280, 2),
      item("Vanity", 116, 284, 2),
      item("Door", 148, 207, 1),
      // Back run, with a shared 66 cm worktop depth and a 1.23 m aisle.
      item("Fridge", 166, 20),
      { ...item("Counter", 195, 18), span: [0.9, 0.66] },
      { ...item("Stove", 221, 18), span: [0.66, 0.66] },
      { ...item("Counter", 243, 18), span: [0.66, 0.66] },
      { ...item("Sink", 269, 18), span: [0.9, 0.66] },
      { ...item("Dishwasher", 294, 18), span: [0.6, 0.66] },
      { ...item("Island", 227, 86, 2), span: [2.34, 0.96] },
      item("Stool", 202, 111),
      item("Stool", 227, 111),
      item("Stool", 252, 111),
      // A reading corner beside the front glazing, clear of the entry route.
      item("Rug", 193, 260, 0, 0.78),
      item("Armchair", 175, 255, 3),
      item("Ottoman", 207, 255, 0, 0.85),
      item("Floor lamp", 160, 280),
      item("Plant", 228, 279, 0, 1.18),
      item("Plant", 374, 26, 0, 1.4),
      item("Rug", 340, 88, 1, 1.14),
      item("Dining table", 340, 88, 1),
      item("Chair", 313, 73, 3),
      item("Chair", 313, 103, 3),
      item("Chair", 367, 73, 1),
      item("Chair", 367, 103, 1),
      item("Rug", 327, 222, 0, 1.12),
      item("Sofa", 327, 187),
      item("Floor lamp", 276, 181),
      item("Coffee table", 327, 223),
      item("TV console", 346, 284, 2),
      item("Plant", 379, 185),
      item("Armchair", 377, 235, 1),
      item("Door", 281, 296, 0, 1.15),
      item("Door", 148, 106, 1),
      item("Window", 73, 4, 0, 1.25),
      item("Glass wall", 4, 105, 1, 1.24),
      item("High window", 45, 296),
      item("Timber screen", 116, 299, 0, 1.12),
      item("Limestone panel", 249, 299),
      item("Limestone panel", 313, 299),
      item("Timber screen", 363, 299, 0, 1.39),
      item("Timber screen", 399, 280, 1, 0.76),
      item("Glass wall", 396, 88, 1, 1.36),
      item("Glass wall", 396, 215, 1, 1.04),
      item("High window", 270, 4, 0, 1.05),
      item("Window", 347, 4),
      item("Glass wall", 195, 296),
    ],
  };
}

type SymbolEvidence = {
  ink: Uint8Array;
  inside?: Uint8Array;
  thinWalls: boolean;
  symbols?: Item[];
};

// Infer detached symbols from their connected ink, physical size and aspect ratio.
export function recognize(
  plan: Plan,
  width: number,
  threshold: number,
  evidence?: SymbolEvidence,
): Plan {
  const { w, h, source } = plan;
  if (!source) return plan;
  const unit = width / w,
    pixels = plan.pixels.slice(),
    items: Item[] = evidence?.symbols?.slice() ?? [];
  const ink =
    // Symbols often touch a printed wall. Split on the accepted structure
    // so one connected room does not swallow all of its furnishings.
    evidence?.ink.map((value, i) => (pixels[i] ? 0 : value)) ??
    pixels.map((_, i) =>
      Number(source.data[i * 4 + 1] < Math.max(190, threshold)),
    );
  for (let i = 0; i < ink.length && items.length < 100; i++) {
    if (!ink[i]) continue;
    const stack = [i];
    ink[i] = 0;
    let l = w,
      t = h,
      r = 0,
      b = 0;
    for (let k = 0; k < stack.length; k++) {
      const j = stack[k],
        x = j % w,
        y = Math.floor(j / w);
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
      for (const n of [j - w, j + w, j - 1, j + 1]) {
        if (ink[n] && Math.abs((n % w) - x) <= 1) {
          stack.push(n);
          ink[n] = 0;
        }
      }
    }
    const a = r - l + 1,
      d = b - t + 1,
      long = Math.max(a, d) * unit,
      short = Math.min(a, d) * unit;
    if (
      short < 0.35 ||
      long > 2.65 ||
      long / short > 4 ||
      stack.length < 1.7 * (a + d) ||
      stack.length > 0.55 * a * d
    )
      continue;
    const x = (l + r + 1) / 2,
      y = (t + b + 1) / 2;
    if (evidence) {
      const middle = Math.floor(y) * w + Math.floor(x);
      if ((evidence.inside && !evidence.inside[middle]) || pixels[middle])
        continue;
      // A furniture symbol needs ink near its perimeter. Dense notes, tree
      // hatching and room labels should not become beds or cabinets.
      const inset = Math.max(1, Math.round(0.08 * Math.min(a, d)));
      let border = 0;
      const edges = [
        new Set<number>(),
        new Set<number>(),
        new Set<number>(),
        new Set<number>(),
      ];
      for (const j of stack) {
        const x = j % w,
          y = Math.floor(j / w);
        if (Math.min(x - l, r - x, y - t, b - y) < inset) border++;
        if (x - l < inset) edges[0].add(y);
        if (r - x < inset) edges[1].add(y);
        if (y - t < inset) edges[2].add(x);
        if (b - y < inset) edges[3].add(x);
      }
      // A door swing reaches the edge of its box at a single point, while
      // furniture symbols have a substantial outline on all four sides.
      if (
        border < (a + d) * 0.85 ||
        edges.some((side, index) => side.size < (index < 2 ? d : a) * 0.24)
      )
        continue;
    }
    if (
      items.some((o) => {
        const [u, v, s, z] = bounds(o, unit);
        return x >= u && x <= u + s && y >= v && y <= v + z;
      })
    )
      continue;
    const ratio = long / short;
    const rounded = !stack.some((j) => {
      const x = j % w,
        y = Math.floor(j / w);
      return (
        Math.min(x - l, r - x) + Math.min(y - t, b - y) < Math.min(a, d) * 0.05
      );
    });
    let innerInk = 0;
    if (rounded && evidence) {
      const pad = Math.ceil(Math.min(a, d) * 0.12);
      for (let row = t + pad; row <= b - pad; row++)
        for (let col = l + pad; col <= r - pad; col++)
          innerInk += evidence.ink[row * w + col];
    }
    const kind: Kind =
      rounded &&
      evidence &&
      innerInk < 0.35 * Math.min(a, d) &&
      ratio > 1.78 &&
      ratio < 2.55 &&
      long >= 1.45 &&
      short > 0.62 &&
      short < 1.2
        ? "Bath"
        : long < 0.68
          ? "Chair"
          : long < 0.9 && short < 0.55
            ? "Toilet"
            : long < 1
              ? "Armchair"
              : long > 1.78 && short > 1.14 && ratio < 1.7
                ? "Bed"
                : long > 1.8 && short > 0.73
                  ? "Sofa"
                  : long > 1.4 && short < 0.7
                    ? "Counter"
                    : long > 1.35
                      ? "Dining table"
                      : "Coffee table";
    const [mw, md] = sizes[kind];
    const scale = Math.min(long / Math.max(mw, md), short / Math.min(mw, md));
    const proposed = item(kind, x, y, Number(a > d !== mw > md), scale);
    if (evidence) {
      proposed.scale = 1;
      proposed.span = proposed.turn
        ? [d * unit, a * unit]
        : [a * unit, d * unit];
      const [left, top, cols, rows] = bounds(proposed, unit);
      let blocked = false;
      for (let row = top; row < top + rows; row++)
        if (
          pixels.subarray(row * w + left, row * w + left + cols).includes(1)
        ) {
          blocked = true;
          break;
        }
      if (blocked) continue;
    }
    items.push(proposed);
    // Automatic detection has already separated wall structure from symbols.
    // Even in manual mode never erase unrelated strokes inside a bounding box.
    if (!evidence) for (const j of stack) pixels[j] = 0;
  }
  // Match gaps bounded by two straight wall runs on adjacent scanlines.
  function gaps(
    rows: number,
    cols: number,
    stride: number,
    step: number,
    turn: number,
  ) {
    const minRun = Math.max(5, Math.ceil(0.235 / unit));
    const runs = new Map<
      number,
      { start: number; end: number; first: number; last: number }
    >();
    for (let row = 0; row < rows; row++) {
      let previous = -1;
      for (let x = 0; x < cols; ) {
        if (!pixels[row * stride + x * step]) {
          x++;
          continue;
        }
        const first = x;
        while (x < cols && pixels[row * stride + x * step]) x++;
        if (x - first < minRun) {
          previous = -1;
          continue;
        }
        const length = (first - previous) * unit;
        if (previous >= 0 && length >= 0.56 && length <= 2.45) {
          const key = previous * cols + first;
          const old = runs.get(key);
          if (old && old.last === row - 1) old.last = row;
          else if (!old || old.last === old.first)
            runs.set(key, {
              start: previous,
              end: first,
              first: row,
              last: row,
            });
        }
        previous = x;
      }
    }
    for (const r of runs.values()) {
      if (
        (r.last === r.first && !evidence?.thinWalls) ||
        (r.last - r.first + 1) * unit > 0.45 ||
        items.length >= 120
      )
        continue;
      const along = (r.start + r.end) / 2,
        across = (r.first + r.last + 1) / 2;
      const length = (r.end - r.start) * unit;
      let glazed = false;
      if (evidence) {
        // A narrow window can be door-sized. Look for a continuous glazing
        // line across the opening, away from the ends of the jambs.
        for (let row = r.first; row <= r.last; row++) {
          let hits = 0;
          for (let k = r.start; k < r.end; k++)
            hits += evidence.ink[row * stride + k * step];
          if (hits >= (r.end - r.start) * 0.73) {
            glazed = true;
            break;
          }
        }
        // Do not put glazing across an unmarked interior passage.
        if (length > 1.18 && !glazed && evidence.inside) {
          const middle = Math.floor(along) * step;
          const pad = Math.max(2, Math.round(0.14 / unit));
          if (
            evidence.inside[(r.first - pad) * stride + middle] &&
            evidence.inside[(r.last + pad) * stride + middle]
          )
            continue;
        }
      }
      const kind = glazed || length > 1.18 ? "Window" : "Door";
      const x = turn ? across : along,
        y = turn ? along : across;
      if (!items.some((o) => Math.hypot(o.x - x, o.y - y) * unit < 0.4))
        items.push(item(kind, x, y, turn, length / sizes[kind][0]));
    }
  }
  gaps(h, w, w, 1, 0);
  gaps(w, h, 1, w, 1);
  return { ...plan, pixels, items };
}

export type Part = [
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  boolean,
];
// Horizontal coordinates are fractions of the footprint. Vertical distances are metres.
export function parts(kind: Kind, height: number, workstation = false) {
  const out: Part[] = [];
  const oak = "#a16c47",
    dark = "#403c35",
    linen = "#eae3d6",
    sage = "#708478",
    white = "#fcfaf4",
    glass = "#9cc2c8";
  function box(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    round = false,
  ) {
    if (h > 0) out.push([c, x, y, z, w, h, d, round]);
  }
  const slab = (c: string, y: number, h: number) => box(c, 0, y, 0, 1, h, 1);
  const legs = (h: number) => {
    for (const x of [-0.4, 0.4])
      for (const z of [-0.38, 0.38]) box(dark, x, 0, z, 0.075, h, 0.1);
  };
  switch (kind) {
    case "Car":
    case "SUV": {
      // Simplified plan silhouettes. The 3D model uses lofted body panels.
      const suv = kind === "SUV";
      const paint = suv ? "#e7e5dc" : "#ad2831";
      box(paint, 0, 0.2, 0, 0.94, 0.6, 1, !suv);
      box(
        "#243540",
        0,
        0.8,
        suv ? 0.136 : 0.075,
        0.82,
        0.38,
        suv ? 0.69 : 0.61,
        !suv,
      );
      box(
        paint,
        0,
        1.18,
        suv ? 0.183 : 0.045,
        0.68,
        0.1,
        suv ? 0.5 : 0.2,
        !suv,
      );
      for (const sign of [-1, 1]) {
        box(paint, sign * 0.45, 0.85, -0.15, 0.1, 0.1, 0.045, true);
        box(
          "#fcf0ce",
          sign * 0.327,
          0.58,
          suv ? -0.472 : -0.441,
          suv ? 0.202 : 0.145,
          0.08,
          suv ? 0.034 : 0.067,
          true,
        );
        if (suv) {
          box("#33383d", sign * 0.32, 1.29, 0.18, 0.029, 0.06, 0.48);
          box("#ba2233", sign * 0.34, 0.98, 0.473, 0.181, 0.125, 0.036, true);
        }
      }
      if (!suv) box("#f45345", 0, 0.68, 0.468, 0.72, 0.042, 0.022, true);
      break;
    }
    case "Parking bay":
      for (const s of [-1, 1]) box(white, s * 0.49, 0.004, 0, 0.02, 0.009, 1);
      box(white, 0, 0.004, -0.495, 1, 0.009, 0.01);
      box("#8a8f89", 0, 0, -0.38, 0.66, 0.1, 0.025);
      break;
    case "Column":
    case "Round column":
      box("#c5c4b9", 0, 0, 0, 1, height, 1, kind === "Round column");
      break;
    case "Beam":
      slab(oak, height - 0.22, 0.22);
      break;
    case "Railing":
    case "Fence":
    case "Gate": {
      const h = kind === "Railing" ? 1.05 : 1.65;
      for (let i = 0; i < 15; i++)
        box(
          kind === "Fence" ? oak : dark,
          (i - 7) / 15,
          0,
          0,
          kind === "Fence" ? 0.058 : 0.015,
          h,
          0.55,
        );
      for (const y of [0.12, h - 0.065]) slab(dark, y, 0.065);
      break;
    }
    case "Tree":
      box("#73573d", 0, 0, 0, 0.1, 2.15, 0.1, true);
      for (let i = 0; i < 7; i++)
        box(
          ["#527350", "#759465", "#63865c"][i % 3],
          0.21 * Math.cos(i * 2.4),
          1.4 + i * 0.16,
          0.21 * Math.sin(i * 2.4),
          0.57,
          1.35,
          0.57,
          true,
        );
      box("#819966", 0, 2.48, 0, 0.62, 1.04, 0.62, true);
      break;
    case "Planter":
    case "Hedge":
      if (kind === "Planter") slab("#ba8465", 0, 0.41);
      for (let i = 0; i < 5; i++)
        box(
          i % 2 ? "#63865c" : "#54704c",
          (i - 2) * 0.18,
          kind === "Planter" ? 0.39 : 0,
          0,
          0.27,
          kind === "Planter" ? 0.34 : 1.04,
          0.96,
          true,
        );
      break;
    case "Path light":
      box(dark, 0, 0, 0, 1, 0.04, 1, true);
      box(dark, 0, 0.04, 0, 0.6, 0.46, 0.6, true);
      box("#ffe9bc", 0, 0.5, 0, 0.66, 0.13, 0.66, true);
      box(dark, 0, 0.63, 0, 0.85, 0.032, 0.85, true);
      break;
    case "Lounger":
      legs(0.24);
      slab(oak, 0.24, 0.065);
      box("#e9dfc6", 0, 0.305, 0.145, 0.93, 0.09, 0.68);
      box("#e9dfc6", 0, 0.305, -0.345, 0.93, 0.13, 0.285);
      box("#78918a", 0, 0.435, -0.39, 0.78, 0.09, 0.135);
      break;
    case "Sun lounger":
      slab(oak,0.2,0.07);
      box(linen,0,0.27,0.16,0.86,0.09,0.64);
      box(linen,0,0.27,-0.326,0.86,0.48,0.31);
      box("#477b76",0,0.75,-0.39,0.72,0.09,0.1,true);
      for(const z of [0.32,0.36]) box("#477b76",0,0.36,z,0.86,0.005,0.018);
      break;
    case "Chaise lounge":
      box("#aa6346",0,0.15,0,1,0.25,1,true);
      box("#d89670",0.065,0.4,0.06,0.83,0.12,0.83,true);
      box("#b87b5d",0,0.4,-0.42,0.97,0.42,0.16,true);
      box("#b87b5d",-0.43,0.4,-0.16,0.13,0.26,0.59,true);
      box(linen,0.05,0.52,-0.3,0.67,0.16,0.12,true);
      break;
    case "In-pool lounger":
      box(white,0,0,0,1,0.19,1,true);
      box("#e5e9e6",0,0.19,-0.035,0.81,0.08,0.74,true);
      box("#538e92",0,0.27,-0.36,0.71,0.08,0.105,true);
      for(const x of [-0.16,0.16]) box("#5d9294",x,0.27,0,0.08,0.005,0.031,true);
      break;
    case "Poolside daybed":
      slab(oak,0.14,0.16);
      box(linen,0,0.3,0,0.96,0.2,0.94);
      for(const side of [-1,1]){
        box(white,side*0.21,0.5,-0.35,0.4,0.4,0.145,true);
        box(sage,side*0.29,0.5,-0.22,0.18,0.24,0.11,true);
        box(oak,side*0.477,0,-0.3,0.046,1.88,0.39);
      }
      box("#6e9991",0,0.5,0.32,0.96,0.025,0.17);
      for (const z of [0.26,0.38]) box(white,0,0.525,z,0.96,0.004,0.014);
      break;
    case "Bench":
      legs(0.44);
      for (let i = -2; i <= 2; i++) box(oak, 0, 0.44, i * 0.19, 1, 0.055, 0.16);
      for (let i = 0; i < 3; i++)
        box(oak, 0, 0.51 + i * 0.13, -0.45, 1, 0.11, 0.08);
      break;
    case "Pool":
      slab("#d8d6c8", 0, 0.14);
      box("#69bac3", 0, 0.14, 0, poolWater.width, poolWater.height-0.14, poolWater.depth);
      break;
    case "Pergola":
      for (const x of [-0.46, 0.46])
        for (const z of [-0.46, 0.46]) box(oak, x, 0, z, 0.045, 2.42, 0.045);
      for (const z of [-0.46, 0.46]) box(oak, 0, 2.42, z, 1, 0.12, 0.045);
      for (let i = -5; i <= 5; i++) box(oak, i * 0.095, 2.54, 0, 0.03, 0.12, 1);
      break;
    case "Patio table":
    case "Stool": {
      const h = kind === "Stool" ? 0.63 : 0.73;
      box(dark, 0, 0, 0, 0.55, 0.035, 0.55, true);
      box(dark, 0, 0, 0, 0.11, h, 0.11, true);
      box(oak, 0, h, 0, 1, 0.065, 1, true);
      break;
    }
    case "Floor lamp":
      box(dark, 0, 0, 0, 0.73, 0.045, 0.73, true);
      box(dark, 0, 0, 0, 0.06, 1.52, 0.06, true);
      box("#ffe9bc", 0, 1.34, 0, 1, 0.38, 1, true);
      break;
    case "Computer":
    case "Television": {
      const pc = kind === "Computer",
        y = pc ? 0.75 : 0.48;
      box(dark, 0, y, 0, 0.36, 0.03, 0.7);
      box(dark, 0, y, 0, 0.07, 0.22, 0.15);
      box("#202628", 0, y + 0.15, 0, 1, pc ? 0.39 : 0.78, 0.18);
      box("#3e505c", 0, y + 0.17, 0.096, 0.965, pc ? 0.35 : 0.74, 0.02);
      break;
    }
    case "Ottoman":
      box(sage, 0, 0, 0, 1, 0.43, 1, true);
      break;
    case "Office chair":
      box(dark, 0, 0.05, 0, 0.78, 0.06, 0.78, true);
      box(dark, 0, 0.1, 0, 0.12, 0.34, 0.12, true);
      box(sage, 0, 0.43, 0, 0.94, 0.12, 0.88);
      box(sage, 0, 0.49, -0.42, 0.87, 0.6, 0.13);
      break;
    case "Dresser":
      slab(oak, 0, 0.85);
      for (let i = 0; i < 3; i++) {
        box(linen, 0, 0.05 + 0.26 * i, 0.495, 0.96, 0.245, 0.045);
        box(dark, 0, 0.16 + 0.26 * i, 0.53, 0.17, 0.025, 0.04);
      }
      break;
    case "Oven":
    case "Dishwasher":
      slab("#b6bcbc", 0, 0.88);
      box(kind === "Oven" ? dark : "#91999d", 0, 0.12, 0.495, 0.91, 0.54, 0.04);
      box(dark, 0, 0.72, 0.52, 0.77, 0.04, 0.06);
      if (kind === "Oven")
        for (const x of [-0.25, 0.25])
          for (const z of [-0.25, 0.25])
            box(dark, x, 0.88, z, 0.31, 0.02, 0.31, true);
      break;
    case "Limestone panel": {
      const courses = ["#cbbba4", "#d7cab5", "#d1c2ad", "#dacdb8"];
      slab("#867967", 0, height);
      for (let i = 0; i < 8; i++)
        box(
          courses[i % 4],
          0,
          (height * i) / 8,
          0.5,
          1,
          height / 8 - 0.009,
          0.14,
        );
      break;
    }
    case "Timber screen":
      for (let j = 0; j < 18; j++)
        box(oak, (j + 0.5) / 18 - 0.5, 0, 0, 0.04, height, 1);
      break;
    case "Door":
    case "Glass wall":
    case "High window":
    case "Window": {
      const window = isWindow(kind),
        s =
          kind === "High window"
            ? Math.min(1.58, height * 0.56)
            : kind === "Window"
              ? Math.min(0.84, height * 0.32)
              : 0,
        e = Math.min(window ? 2.32 : 2.18, height);
      slab(white, 0, s);
      slab(white, e, height - e);
      for (const x of [-0.483, 0.483]) box(dark, x, s, 0, 0.035, e - s, 1);
      box(dark, 0, e - 0.07, 0, 1, 0.07, 1);
      if (window) {
        box(glass, 0, s, 0, 0.94, e - s - 0.07, 0.12);
        box(dark, 0, s, 0, 0.02, e - s, 0.6);
        slab(dark, s, 0.06);
      } else {
        box(oak, 0, 0, 0, 0.94, e - 0.07, 0.23);
        box(dark, 0.33, e * 0.45, 0, 0.04, 0.4, 0.54);
      }
      break;
    }
    case "Bed":
      slab(oak, 0, 0.32);
      slab(linen, 0.32, 0.23);
      box(oak, 0, 0, -0.47, 1, 1, 0.06);
      box(sage, 0, 0.55, 0.16, 1, 0.1, 0.68);
      for (const x of [-0.24, 0.24])
        box(white, x, 0.55, -0.31, 0.41, 0.14, 0.24);
      break;
    case "Sofa":
    case "Armchair": {
      const n = kind === "Sofa" ? 3 : 1;
      legs(0.15);
      slab(sage, 0.15, 0.24);
      for (let j = 0; j < n; j++) {
        const x = ((j + 0.5) * 0.8) / n - 0.4;
        box(sage, x, 0.38, 0.1, 0.78 / n, 0.12, 0.76);
        box(sage, x, 0.39, -0.385, 0.79 / n, 0.52, 0.22);
      }
      for (const x of [-0.45, 0.45]) box(sage, x, 0.15, 0, 0.1, 0.53, 1);
      break;
    }
    case "Dining table":
    case "Desk":
    case "Coffee table":
    case "Chair": {
      const top =
        kind === "Chair" ? 0.43 : kind === "Coffee table" ? 0.36 : 0.74;
      legs(top);
      slab(oak, top, 0.06);
      if (kind === "Desk" && workstation) {
        // The monitor and peripherals move and rotate with the desktop.
        box(dark, 0, 0.8, -0.19, 0.18, 0.018, 0.24);
        box(dark, 0, 0.818, -0.23, 0.035, 0.2, 0.05);
        box("#1d242a", 0, 0.93, -0.2, 0.48, 0.39, 0.064);
        box("#253e51", 0, 0.945, -0.165, 0.46, 0.36, 0.008);
        box("#273038", 0, 0.8, 0.2, 0.31, 0.022, 0.225);
        box("#273038", 0.21, 0.8, 0.2, 0.045, 0.035, 0.15);
      }
      if (kind === "Chair") box(oak, 0, 0.45, -0.44, 1, 0.45, 0.11);
      break;
    }
    case "Rug":
      slab("#c1b399", 0, 0.015);
      break;
    case "Plant":
      box("#b57853", 0, 0, 0, 0.65, 0.48, 0.65, true);
      box("#493927", 0, 0.48, 0, 0.59, 0.02, 0.59, true);
      break;
    case "Stairs":
      for (let i = 0; i < 15; i++)
        box(oak, 0, 0, (i - 7) / 15, 1, (height * (15 - i)) / 15, 1 / 15);
      break;
    case "Ladder": {
      // A fixed ladder at the far edge of the hatch, facing local +Z.
      const count = Math.max(3, Math.round(height / 0.28));
      for (const side of [-1, 1]) {
        box(dark, side * 0.39, 0, -0.31, 0.065, height, 0.095);
        for (const y of [0.05, height * 0.48, height - 0.1])
          box(dark, side * 0.39, y, -0.43, 0.057, 0.045, 0.14);
      }
      for (let i = 1; i < count; i++)
        box(oak, 0, (i * height) / count - 0.02, -0.31, 0.72, 0.04, 0.11);
      break;
    }
    case "Elevator": {
      // Recessed, centre-opening doors and call station on the +Z face.
      const h = Math.min(2.16, height * 0.86);
      box("#d9d5ca", 0, 0, -elevatorRecess / 2, 1, height, 1 - elevatorRecess);
      box(dark, 0, 0, 0.472, 0.67, h, 0.004);
      for (const side of [-1, 1]) {
        box("#b9c1c1", side * 0.146, 0.015, 0.477, 0.286, h - 0.085, 0.006);
        box("#717978", side * 0.319, 0, 0.486, 0.035, h, 0.028);
      }
      box("#717978", 0, h - 0.054, 0.486, 0.604, 0.054, 0.028);
      box("#717978", 0, 0, 0.487, 0.603, 0.014, 0.026);
      box(dark, 0, h + 0.018, 0.475, 0.15, 0.095, 0.01);
      box("#ffe9bc", 0, h + 0.053, 0.481, 0.061, 0.018, 0.003);
      box(dark, 0.405, h * 0.45, 0.477, 0.056, 0.2, 0.014);
      for (const offset of [0.05, 0.12])
        box("#ffe9bc", 0.405, h * 0.45 + offset, 0.486, 0.019, 0.025, 0.004);
      break;
    }
    case "Toilet":
      box(white, 0, 0, 0.09, 0.94, 0.43, 0.8, true);
      box(white, 0, 0, -0.38, 1, 0.82, 0.24);
      box("#b2c7ca", 0, 0.43, 0.1, 0.6, 0.01, 0.45, true);
      break;
    case "Shower":
      slab(white, 0, 0.08);
      box(glass, -0.48, 0.08, 0, 0.03, 1.95, 1);
      box(glass, 0, 0.08, -0.48, 1, 1.95, 0.03);
      break;
    case "Vanity":
      slab(oak, 0.24, 0.49);
      slab(white, 0.73, 0.045);
      box(dark, 0, 0.47, 0.501, 0.98, 0.012, 0.01);
      box(white, 0, 0.775, 0.08, 0.48, 0.12, 0.7, true);
      box("#cedbd9", 0, 0.895, 0.08, 0.41, 0.005, 0.59, true);
      box("#b79051", 0, 0.775, -0.35, 0.025, 0.23, 0.06);
      box("#b79051", 0, 0.985, -0.22, 0.025, 0.025, 0.3);
      break;
    case "Bath":
      slab(white, 0, 0.55);
      box(glass, 0, 0.55, 0, 0.87, 0.01, 0.76);
      break;
    case "Bookshelf":
      for (let i = 0; i < 6; i++) slab(oak, i * 0.36, 0.04);
      for (const x of [-0.47, 0.47]) box(oak, x, 0, 0, 0.06, 1.84, 1);
      break;
    default: {
      const h =
        kind === "Fridge" || kind === "Wardrobe"
          ? 1.98
          : kind === "TV console" || kind === "Nightstand"
            ? 0.48
            : 0.88;
      slab(kind === "Washer" || kind === "Fridge" ? linen : oak, 0, h);
      slab(linen, h, 0.04);
      box(dark, 0, 0.04, 0.5, 0.012, h - 0.06, 0.016);
      if (kind === "Sink") {
        box(glass, 0, h + 0.04, 0.06, 0.73, 0.02, 0.59);
        box(dark, 0, h + 0.04, -0.34, 0.05, 0.23, 0.06);
      }
      if (kind === "Stove")
        for (const x of [-0.22, 0.22])
          for (const z of [-0.23, 0.23])
            box(dark, x, h + 0.04, z, 0.32, 0.025, 0.32, true);
      if (kind === "TV console")
        box("#262825", 0, h + 0.04, -0.25, 0.84, 0.84, 0.09);
      if (kind === "Washer") box(dark, 0, 0.22, 0.51, 0.66, 0.5, 0.04);
    }
  }
  return out;
}
