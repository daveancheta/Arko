import { dimensions, isWindow, type Item } from "./objects.ts";
import type { Plan } from "./plan.ts";
import type { structure } from "./structure.ts";

export type LightSettings = {
  time: number;
  rotation: number;
  exposure: number;
  lamps: "auto" | "on" | "off";
};

function fade(start: number, end: number, n: number) {
  const t = Math.min(1, Math.max(0, (n - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// A repeatable studio sun path, with the front of the drawing facing +Z.
// The clock is local solar time, independent of the browser's timezone.
export function daylight({ time, rotation, exposure, lamps }: LightSettings) {
  const phase = ((time - 6) * Math.PI) / 12;
  const angle = (rotation * Math.PI) / 180;
  const x = Math.cos(phase) * 0.88,
    y = Math.sin(phase) * 0.88;
  const z = Math.sqrt(1 - 0.88 ** 2);
  const day = fade(-0.31, 0.32, y);
  const direct = fade(0, 0.21, y);
  const golden = (1 - fade(0.11, 0.58, y)) * fade(-0.29, 0, y);
  const automatic = 1 - fade(0.09, 0.47, y);
  return {
    direction: [
      x * Math.cos(angle) + z * Math.sin(angle),
      y,
      z * Math.cos(angle) - x * Math.sin(angle),
    ] as const,
    day,
    direct,
    golden,
    automatic,
    lampPower: lamps === "auto" ? automatic : lamps === "on" ? 1 : 0,
    exposure: 2 ** exposure,
  };
}

type Layout = Pick<
  ReturnType<typeof structure>,
  "cuts" | "site" | "unit" | "floor" | "walls"
>;
type Source = { x: number; z: number; power: number };

// Local offsets match the fixtures generated in interior.ts, including
// resized islands and rotated range hoods. All offsets here are in metres.
export function fixtures(items: Item[], unit: number, height: number) {
  const lights: (Source & {
    pendant: boolean;
    y: number;
    kind: Item["kind"];
  })[] = [];
  for (const item of items) {
    const [a, b] = dimensions(item);
    const angle = (item.turn * Math.PI) / 2;
    function add(
      u: number,
      y: number,
      v: number,
      power: number,
      pendant = false,
    ) {
      lights.push({
        x: item.x * unit + Math.cos(angle) * u - Math.sin(angle) * v,
        z: item.y * unit + Math.sin(angle) * u + Math.cos(angle) * v,
        y,
        power,
        pendant,
        kind: item.kind,
      });
    }
    if (height >= 2.25 && item.kind === "Island") {
      for (const side of [-1, 1]) add(side * a * 0.26, 1.81, 0, 0.7, true);
    } else if (height >= 2.25 && item.kind === "Dining table")
      add(0, 1.81, 0, 1, true);
    else if (item.kind === "Floor lamp") add(0, 1.53, 0, 1.35);
    else if (item.kind === "Nightstand") add(0, 0.825, 0, 0.9);
    else if (item.kind === "Vanity" && height >= 2.1) {
      for (const side of [-1, 1])
        add(side * a * 0.43, 1.55, -b / 2 + 0.06, 0.58);
    } else if (item.kind === "Stove" && height > 1.94) add(0, 1.77, 0.08, 0.65);
  }
  return lights;
}

// Bake two independent indirect-light fields per storey. The sun still casts
// full 3D shadows. Only the diffuse sky and lamp bounce use this approximation.
export function bakeLighting(layout: Layout, plan: Plan, height: number) {
  const { cuts, unit, site } = layout;
  const [left, back, width, depth] = site.map((n) => n * unit);
  const scale = Math.min(12, 192 / Math.max(width, depth));
  const cols = Math.ceil(width * scale) + 2,
    rows = Math.ceil(depth * scale) + 2;
  const sky = new Float32Array(cols * rows),
    warm = new Float32Array(cols * rows);
  const onFloor = (x: number, z: number) =>
    layout.floor.some(
      ([a, b, w, d]) =>
        x >= a * unit &&
        z >= b * unit &&
        x < (a + w) * unit &&
        z < (b + d) * unit,
    );
  const windows: Source[] = [];
  for (const { item, rect, sill, head } of cuts) {
    if (!isWindow(item.kind)) continue;
    const [x, z, w, d] = rect.map((n) => n * unit);
    const vertical = item.turn % 2 !== 0;
    const length = vertical ? d : w;
    const count = Math.min(8, Math.ceil(length / 0.9));
    const offset = 0.09;
    for (let i = 0; i < count; i++) {
      const along = (length * (i + 0.5)) / count;
      const ax = x + (vertical ? -offset : along),
        az = z + (vertical ? along : -offset);
      const bx = x + (vertical ? w + offset : along),
        bz = z + (vertical ? along : d + offset);
      const a = onFloor(ax, az),
        b = onFloor(bx, bz);
      if (a === b) continue; // An internal partition is not a source of sky.
      windows.push({
        x: a ? ax : bx,
        z: a ? az : bz,
        power: ((head - sill) * length) / count,
      });
    }
  }
  const lamps = fixtures(plan.items ?? [], unit, height);
  // Test rays against measured wall rectangles. Unlike stepping through the
  // plan pixels, this keeps thin walls opaque even on a very large lot.
  const walls = layout.walls.map(([x, z, w, d]) => ({
    x0: x * unit,
    z0: z * unit,
    x1: (x + w) * unit,
    z1: (z + d) * unit,
  }));
  function spread(sources: Source[], target: Float32Array, radius: number) {
    for (const { x, z, power } of sources) {
      const nearby = walls.filter(
        (r) =>
          r.x0 < x + radius &&
          r.z0 < z + radius &&
          r.x1 > x - radius &&
          r.z1 > z - radius,
      );
      const u = (x - left) * scale + 1,
        v = (z - back) * scale + 1;
      const reach = radius * scale;
      for (
        let j = Math.max(1, Math.floor(v - reach));
        j <= Math.min(rows - 2, v + reach);
        j++
      ) {
        pixel: for (
          let i = Math.max(1, Math.floor(u - reach));
          i <= Math.min(cols - 2, u + reach);
          i++
        ) {
          const dx = (i + 0.5 - u) / scale,
            dz = (j + 0.5 - v) / scale;
          const r2 = dx * dx + dz * dz;
          if (r2 >= radius * radius) continue;
          const invX = 1 / (dx || 1e-9),
            invZ = 1 / (dz || 1e-9);
          for (const r of nearby) {
            const tx0 = (r.x0 - x) * invX,
              tx1 = (r.x1 - x) * invX;
            const tz0 = (r.z0 - z) * invZ,
              tz1 = (r.z1 - z) * invZ;
            const enter = Math.max(0, Math.min(tx0, tx1), Math.min(tz0, tz1));
            const exit = Math.min(1, Math.max(tx0, tx1), Math.max(tz0, tz1));
            // A ray tangent to a corner should give the same answer after
            // the building is translated to the centre of a larger site.
            if (enter + 1e-8 < exit) continue pixel;
          }
          target[j * cols + i] +=
            (power * (1 - r2 / (radius * radius)) ** 2) / (1 + r2 * 0.54);
        }
      }
    }
  }
  spread(windows, sky, 5.5);
  spread(lamps, warm, 4.5);
  return { sky, warm, lamps, left, back, scale, cols, rows };
}

export const defaultLighting: LightSettings = {
  time: 15,
  rotation: 0,
  exposure: 0,
  lamps: "auto",
};
