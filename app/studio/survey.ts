import { footprint } from "./footprint.ts";
import { solids, type Plan, type Rect } from "./plan.ts";
import {
  bounds,
  opening,
  item,
  sizes,
  type Kind,
  type Item,
} from "./objects.ts";
import { tones } from "./scan.ts";

export type Word = { text: string; x: number; y: number; confidence: number };
export const roomTypes = [
  "Unclassified",
  "Bedroom",
  "Kitchen",
  "Bathroom",
  "Living",
  "Dining",
  "Hallway",
];
const roomsByName: Record<string, string> = {
  bed: "Bedroom",
  bedroom: "Bedroom",
  br: "Bedroom",
  kitchen: "Kitchen",
  kitch: "Kitchen",
  bath: "Bathroom",
  bathroom: "Bathroom",
  wc: "Bathroom",
  toilet: "Bathroom",
  living: "Living",
  lounge: "Living",
  dining: "Dining",
  hall: "Hallway",
  hallway: "Hallway",
  corridor: "Hallway",
};
const fixtures: Record<string, Kind> = {
  fridge: "Fridge",
  ref: "Fridge",
  refrigerator: "Fridge",
  sink: "Sink",
  basin: "Sink",
  stove: "Stove",
  hob: "Stove",
  range: "Stove",
  shower: "Shower",
  tub: "Bath",
  wardrobe: "Wardrobe",
  closet: "Wardrobe",
  cabinet: "Cabinet",
  counter: "Counter",
  sofa: "Sofa",
  chair: "Chair",
  table: "Dining table",
};
type Room = {
  name: string;
  confidence: number;
  box: Rect;
  area: number;
  center: [number, number];
  runs: Rect[];
};
export type Survey = {
  rooms: Room[];
  dimensions: Word[];
  walls: {
    box: Rect;
    length: number;
    thickness: number;
    rotation: number;
    exterior: boolean;
    confidence: number;
  }[];
  unit: number;
};
function intersects(a: Rect, b: Rect) {
  return (
    Math.min(a[0] + a[2], b[0] + b[2]) > Math.max(a[0], b[0]) &&
    Math.min(a[1] + a[3], b[1] + b[3]) > Math.max(a[1], b[1])
  );
}

export function survey(
  plan: Plan,
  width: number,
  words: Word[],
  include = true,
): Plan {
  const { w, h, source } = plan,
    unit = width / w;
  const { mask, barriers, closed } = footprint(plan, width);
  const ids = new Int32Array(w * h),
    q = new Int32Array(w * h);
  const rooms: Room[] = [];
  if (closed)
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] || !mask[i] || barriers[i]) continue;
      let n = 0,
        x0 = w,
        y0 = h,
        x1 = 0,
        y1 = 0;
      function add(j: number) {
        if (mask[j] && !ids[j] && !barriers[j]) {
          ids[j] = -1;
          q[n++] = j;
        }
      }
      add(i);
      for (let k = 0; k < n; k++) {
        const j = q[k],
          x = j % w,
          y = Math.floor(j / w);
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
        if (x) add(j - 1);
        if (x < w - 1) add(j + 1);
        add(j - w);
        add(j + w);
      }
      if (n * unit * unit < 0.65 || n < 60 || rooms.length >= 128) continue;
      const a = x1 - x0 + 1,
        b = y1 - y0 + 1,
        local = new Uint8Array(a * b);
      let nearest = Infinity,
        center: [number, number] = [0, 0];
      for (let k = 0; k < n; k++) {
        const j = q[k],
          x = j % w,
          y = Math.floor(j / w);
        ids[j] = rooms.length + 1;
        local[(y - y0) * a + x - x0] = 1;
        const d = (x - x0 - a / 2) ** 2 + (y - y0 - b / 2) ** 2;
        if (d < nearest) {
          center = [x, y];
          nearest = d;
        }
      }
      rooms.push({
        name: "Unclassified",
        box: [x0, y0, a, b],
        center,
        area: n * unit * unit,
        confidence: 0,
        runs: solids({ w: a, h: b, pixels: local }).map(([x, y, u, v]) => [
          x + x0,
          y + y0,
          u,
          v,
        ]),
      });
    }
  const roomAt = (x: number, y: number) =>
    rooms[ids[Math.floor(y) * w + Math.floor(x)] - 1];
  const labels = words.map((t) => ({
    ...t,
    x: t.x * w,
    y: t.y * h,
    key: t.text.toLowerCase().replace(/[^a-z]/g, ""),
  }));
  for (const t of labels) {
    const room = roomAt(t.x, t.y),
      name = roomsByName[t.key];
    if (
      room &&
      typeof name === "string" &&
      t.confidence > Math.max(48, room.confidence)
    ) {
      room.name = name;
      room.confidence = Math.round(t.confidence);
    }
  }
  const walls = solids(plan).map((box) => {
    const [x, y, a, b] = box;
    const exterior =
      closed &&
      (!x ||
        !y ||
        x + a === w ||
        y + b === h ||
        !mask[(y - 1) * w + x] ||
        !mask[(y + b) * w + x] ||
        !mask[y * w + x - 1] ||
        !mask[y * w + x + a]);
    const support = plan.source
      ? (() => {
          let hits = 0;
          for (let j = 0; j < 12; j++) {
            const u = x + Math.floor((a * (j + 0.5)) / 12),
              v = y + Math.floor((b * (j + 0.5)) / 12);
            const p = plan.source!.data;
            if (
              [
                y * w + u,
                (y + b - 1) * w + u,
                v * w + x,
                v * w + x + a - 1,
              ].some((i) => p[i * 4 + 1] < 180)
            )
              hits++;
          }
          return hits / 12;
        })()
      : 0;
    return {
      box,
      length: Math.max(a, b) * unit,
      thickness: Math.min(a, b) * unit,
      rotation: a >= b ? 0 : 90,
      exterior,
      confidence: Math.round(30 + support * 50 + Number(closed) * 15),
    };
  });
  const dimensions = words.filter(
    (t) =>
      t.text.length >= 3 && /^\d+(?:[.,]\d+)?(?:m|mm|cm|['"])?$/i.test(t.text),
  );
  const result = { rooms, dimensions, walls, unit };
  if (!source || !include) return { ...plan, survey: result };
  const { contrast, levels } = tones(source);
  const threshold = Math.min(
    levels[0] * 0.72,
    Math.max(36, Math.min(...levels)),
  );
  const ink = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < w &&
    y < h &&
    contrast[Math.floor(y) * w + Math.floor(x)] >= threshold;
  // Flood the negative space inside symbol outlines as well. A fitted cabinet
  // can share three edges with its neighbours and has no detached ink component.
  const cells: Item[] = [];
  const seen = barriers.map((p, i) =>
    Number(p || ids[i] <= 0 || contrast[i] >= threshold),
  );
  for (let i = 0; i < seen.length; i++) {
    if (seen[i]) continue;
    let n = 0,
      l = w,
      r = 0,
      t = h,
      b = 0;
    function visit(j: number) {
      if (j >= 0 && j < seen.length && !seen[j]) {
        seen[j] = 1;
        q[n++] = j;
      }
    }
    visit(i);
    for (let k = 0; k < n; k++) {
      const j = q[k],
        x = j % w,
        y = Math.floor(j / w);
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
      if (x) visit(j - 1);
      if (x < w - 1) visit(j + 1);
      visit(j - w);
      visit(j + w);
    }
    const a = r - l + 1,
      d = b - t + 1,
      L = Math.max(a, d) * unit,
      S = Math.min(a, d) * unit;
    if (S < 0.32 || S > 1.25 || L > 4.5 || n < a * d * 0.28) continue;
    const x = (l + r + 1) / 2,
      y = (t + b + 1) / 2,
      room = roomAt(x, y);
    if (!room || a * d * unit * unit > room.area * 0.48) continue;
    let contact = 0,
      structural = 0;
    for (let u = l; u <= r; u++)
      for (const v of [t - 1, b + 1]) {
        if (ink(u, v)) contact++;
        if (barriers[v * w + u]) structural++;
      }
    for (let v = t; v <= b; v++)
      for (const u of [l - 1, r + 1]) {
        if (ink(u, v)) contact++;
        if (barriers[v * w + u]) structural++;
      }
    if (contact < (a + d) * 1.25 || structural > (a + d) * 1.45) continue;
    const explicit = labels.some(
      (z) =>
        typeof fixtures[z.key] === "string" &&
        z.x >= l &&
        z.x <= r &&
        z.y >= t &&
        z.y <= b,
    );
    let kind: Kind | undefined;
    if (room.name === "Kitchen" && S <= 0.96)
      kind = L / S > 2 ? "Counter" : "Cabinet";
    if (room.name === "Bathroom")
      kind = L / S > 1.8 && L > 1.35 ? "Bath" : L < 1.12 ? "Sink" : undefined;
    if (room.name === "Bedroom" && S < 0.85 && L / S >= 2.4) kind = "Wardrobe";
    if (
      room.name === "Living" &&
      L >= 0.8 &&
      L < 1.55 &&
      S >= 0.42 &&
      L / S > 1.35 &&
      n > a * d * 0.58
    )
      kind = "Coffee table";
    if (!kind && !explicit) continue;
    if (
      !explicit &&
      room.name !== "Kitchen" &&
      (plan.items ?? []).some(
        (o) =>
          intersects(bounds(o, unit), [l, t, a, d]) &&
          o.kind !== "Counter" &&
          o.kind !== "Coffee table",
      )
    )
      continue;
    cells.push({
      ...item(kind ?? "Cabinet", x, y),
      span: [a * unit, d * unit],
    });
  }
  const candidates: Item[] = [];
  for (const o of [...cells, ...(plan.items ?? [])]) {
    const box = bounds(o, unit),
      [x, y, a, b] = box;
    if (opening(o)) {
      let swing = 0,
        pivot = 0,
        best = 9;
      if (o.kind === "Door") {
        const r = Math.max(a, b);
        for (const side of [-1, 1])
          for (const hinge of [-1, 1]) {
            let hits = 0;
            for (let k = 1; k < 16; k++) {
              const angle = (k * Math.PI) / 32,
                u = hinge * r * (0.5 - Math.cos(angle)),
                v = side * r * Math.sin(angle);
              const xx = o.x + (o.turn % 2 ? v : u),
                yy = o.y + (o.turn % 2 ? u : v);
              if (
                [-2, -1, 0, 1, 2].some(
                  (d) => ink(xx + d, yy) || ink(xx, yy + d),
                )
              )
                hits++;
            }
            if (hits > best) {
              best = hits;
              pivot = hinge;
              swing = side * hinge * 90;
            }
          }
      }
      candidates.push({
        ...o,
        swing,
        hinge: pivot,
        confidence: swing ? 93 : 72,
      });
      continue;
    }
    const room = roomAt(o.x, o.y);
    if (closed && !room) continue;
    // A symbol may touch a partition but should never straddle one.
    if (
      room &&
      [0.15, 0.85].some((u) =>
        [0.15, 0.85].some((v) => roomAt(x + a * u, y + b * v) !== room),
      )
    )
      continue;
    const label = labels.find(
      (t) =>
        typeof fixtures[t.key] === "string" &&
        t.x >= x &&
        t.x < x + a &&
        t.y >= y &&
        t.y < y + b,
    );
    let kind = o.kind,
      confidence = kind === "Stairs" ? 86 : 52;
    const near = (u: number, v: number) => ink(x + a * u, y + b * v);
    let diag = 0,
      burners = 0;
    for (let j = 2; j <= 8; j++) {
      const t = j / 10;
      diag += Number(near(t, t)) + Number(near(t, 1 - t));
    }
    for (const u of [0.26, 0.74])
      for (const v of [0.26, 0.74]) {
        let hits = 0,
          inner = 0;
        for (let k = 0; k < 16; k++) {
          const angle = (k * Math.PI) / 8;
          if (
            [0.095, 0.12, 0.15, 0.18].some((r) =>
              near(u + r * Math.cos(angle), v + r * Math.sin(angle)),
            )
          ) {
            hits++;
            if ((0.5 - u) * Math.cos(angle) + (0.5 - v) * Math.sin(angle) > 0)
              inner++;
          }
        }
        if (hits >= 9 && inner >= 4) burners++;
      }
    const long = Math.max(a, b) * unit,
      ratio = Math.max(a, b) / Math.min(a, b);
    if (label) {
      kind = fixtures[label.key];
      confidence = Math.round(label.confidence);
    } else if (kind !== "Stairs") {
      if (burners >= 3 && long < 1.35) {
        kind = "Stove";
        confidence = 87;
      } else if (
        room?.name !== "Kitchen" &&
        diag >= 10 &&
        ratio < 1.4 &&
        long >= 0.65 &&
        long < 1.65
      ) {
        kind = "Shower";
        confidence = room?.name === "Bathroom" ? 88 : 62;
      } else if (room?.name === "Bathroom" && long < 1.12) {
        // Test the ends of the bowl. A rectangular vanity can have the
        // same proportions and shift a few pixels on coloured paper.
        let rounded = 0;
        for (const u of [0, 1])
          for (const v of [0, 1]) {
            let corner = false;
            for (let i = -1; i <= Math.floor(a * 0.055); i++)
              for (let j = -1; j <= Math.floor(b * 0.055); j++)
                if (ink(x + (u ? a - 1 - i : i), y + (v ? b - 1 - j : j)))
                  corner = true;
            if (!corner) rounded++;
          }
        kind = ratio > 1.24 && long < 1 && rounded >= 2 ? "Toilet" : "Sink";
        confidence = 64;
      } else if (room?.name === "Bathroom" && ratio > 1.65 && long > 1.3) {
        kind = "Bath";
        confidence = 75;
      } else if (room?.name === "Kitchen" && long < 1.25) {
        const edges = [0, 0, 0, 0];
        for (let k = 2; k <= 8; k++) {
          const f = k / 10,
            hits = [false, false, false, false];
          for (let g = 0.07; g <= 0.3; g += 0.014) {
            const points = [
              near(f, g),
              near(f, 1 - g),
              near(g, f),
              near(1 - g, f),
            ];
            points.forEach((hit, i) => {
              if (hit) hits[i] = true;
            });
          }
          hits.forEach((hit, i) => {
            if (hit) edges[i]++;
          });
        }
        const inset = edges.filter((count) => count >= 4).length >= 3;
        kind =
          diag >= 9 && ratio < 1.35 ? "Fridge" : inset ? "Sink" : "Cabinet";
        confidence = inset ? 71 : 54;
      } else if (
        room?.name === "Bedroom" &&
        kind === "Chair" &&
        plan.items?.some((bed) => {
          if (bed.kind !== "Bed" || roomAt(bed.x, bed.y) !== room) return false;
          const [l, t, w, h] = bounds(bed, unit);
          const gap =
            w < h
              ? Math.abs(o.x - bed.x) - (w + a) / 2
              : Math.abs(o.y - bed.y) - (h + b) / 2;
          const end =
            w < h
              ? Math.min(Math.abs(y - t), Math.abs(y + b - t - h))
              : Math.min(Math.abs(x - l), Math.abs(x + a - l - w));
          return gap >= 0 && gap * unit < 0.3 && end * unit < 0.24;
        })
      ) {
        kind = "Nightstand";
        confidence = 65;
      } else if (room?.name === "Bedroom" && ratio > 2.25 && long > 1) {
        kind = "Wardrobe";
        confidence = 67;
      } else if (room?.name === "Living" && ratio > 1.65 && long > 1.45) {
        kind = "Sofa";
        confidence = 70;
      } else if (room?.name === "Dining" && long > 1) {
        kind = "Dining table";
        confidence = 68;
      } else if (kind === "Bed" && room?.name === "Bedroom") confidence = 83;
    }
    const wide = sizes[kind][0] > sizes[kind][1];
    const turn = Number(a > b !== wide);
    candidates.push({
      ...item(kind, o.x, o.y, turn),
      confidence,
      span: turn ? [b * unit, a * unit] : [a * unit, b * unit],
    });
  }
  const items: Item[] = [];
  for (const o of candidates.sort(
    (a, b) =>
      Number(opening(b)) - Number(opening(a)) ||
      (b.confidence ?? 0) - (a.confidence ?? 0),
  )) {
    if (!items.some((t) => intersects(bounds(t, unit), bounds(o, unit))))
      items.push(o);
  }
  for (const room of rooms) {
    if (room.confidence) continue;
    const types = items
      .filter((o) => roomAt(o.x, o.y) === room)
      .map((o) => o.kind);
    const [, , a, b] = room.box;
    const evidence = [
      types.includes("Bed") && "Bedroom",
      types.includes("Sofa") && "Living",
      types.includes("Dining table") && types.includes("Chair") && "Dining",
      types.some((t) => ["Stove", "Fridge", "Counter"].includes(t)) &&
        "Kitchen",
      types.some((t) => ["Bath", "Shower", "Toilet"].includes(t)) && "Bathroom",
      !types.length && Math.max(a / b, b / a) > 3.3 && "Hallway",
    ].filter(Boolean);
    if (evidence.length === 1) {
      room.name = String(evidence[0]);
      room.confidence = 55;
    }
  }
  return { ...plan, items, survey: result };
}
