import * as T from "three";
import { contactShadows, detail, wallShadows } from "./interior";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { type Surface, Finishes, projectUV } from "./materials";
import {
  bounds,
  aperture,
  opening,
  parts,
  dimensions,
  type Kind,
  isWindow,
} from "./objects";
import { paint, solids, type Rect } from "./plan";
import { footprint, walkStart } from "./footprint";

export type Roof = "Flat" | "Gable";
import { levels, type Stack } from "./levels";
export type Design = Stack & {
  width: number;
  roof: Roof;
};
export type Site = {
  left: number;
  right: number;
  front: number;
  back: number;
  entry: number | null;
};
export const floorColors = ["#e0b988", "#c4c0b6", "#9b6949"];

// Keep draw calls proportional to the material palette rather than the object count.
export class Batch {
  private buckets = new Map<T.Material, T.BufferGeometry[]>();
  constructor(readonly palette: Finishes) {}
  put(geo: T.BufferGeometry, color: string, surface: Surface = "plain") {
    const material = this.palette.get(color, surface);
    const group = this.buckets.get(material) ?? [];
    // Rounded boxes are non-indexed. A bucket must use a single layout.
    if (geo.index) {
      group.push(geo.toNonIndexed());
      geo.dispose();
    } else group.push(geo);
    this.buckets.set(material, group);
  }
  block(
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    surface: Surface = "plain",
    tilt = 0,
  ) {
    const g = new T.BoxGeometry(w, h, d)
      .rotateX(tilt)
      .translate(x, y + h / 2, z);
    if (surface !== "plain")
      projectUV(g, surface === "grass" ? 3.8 : 2.6, surface === "grain");
    this.put(g, color, surface);
  }
  finish(name: string, target: T.Group) {
    for (const [material, geos] of this.buckets) {
      const mesh = new T.Mesh(mergeGeometries(geos), material);
      mesh.castShadow = !material.transparent;
      mesh.receiveShadow = true;
      mesh.name = name;
      target.add(mesh);
      for (const geo of geos) geo.dispose();
    }
    this.buckets.clear();
  }
}

export function release(root: T.Object3D) {
  root.traverse((child) => {
    if (child instanceof T.Mesh) {
      child.geometry.dispose();
      if (child instanceof T.InstancedMesh) child.dispose();
      if (child.userData.ownMaterial) child.material.dispose();
    }
  });
  root.clear();
}

function objectFinish(kind: Kind, color: string): Surface {
  if (color === "#a16c47") return "grain";
  if (color === "#403c35" || color === "#b79051") return "metal";
  if (kind === "Limestone panel") return "stone";
  if (kind === "Ottoman" || kind === "Rug") return "cloth";
  if (kind === "Pool" || color === "#9cc2c8")
    return color === "#d8d6c8" ? "stone" : "water";
  if (kind === "Hedge" || kind === "Planter" || kind === "Tree")
    return color === "#73573d"
      ? "grain"
      : color === "#ba8465"
        ? "ceramic"
        : "foliage";
  if (kind === "Car" || kind === "SUV")
    return color === "#25282c" ? "plain" : "paint";
  if (["Fridge", "Oven", "Dishwasher", "Washer"].includes(kind)) return "paint";
  if (kind === "Floor lamp" && color === "#ffe9bc") return "lit";
  if (
    color === "#fcfaf4" ||
    color === "#eae3d6" ||
    kind === "Vanity" ||
    kind === "Plant"
  )
    return "ceramic";
  return "plain";
}

function buildLevel(
  { plan, width, height, finish, wall, roof }: Design,
  palette: Finishes,
) {
  const unit = width / plan.w,
    depth = plan.h * unit;
  const { mask, barriers, closed, rect, coverage } = footprint(plan, width);
  const [left, back, sx, sz] = rect;
  const x0 = left * unit - width / 2,
    z0 = back * unit - depth / 2;
  const W = sx * unit,
    D = sz * unit,
    cx = x0 + W / 2,
    cz = z0 + D / 2;
  const site: Site = {
    left: x0,
    right: x0 + W,
    front: z0 + D,
    back: z0,
    entry: null,
  };
  const house = new T.Group(),
    covers = new T.Group(),
    doors = new T.Group(),
    porch = new T.Group();
  const builder = new Batch(palette);
  const cut = { ...plan, pixels: plan.pixels.slice() };
  const blockers: Rect[] = [];
  const edits = plan.items ?? [];
  const slab = solids({ ...plan, pixels: mask });
  const oak = "#a16c47",
    graphite = "#373c3a";
  const isStone = finish === floorColors[1];
  // Preserve the exact region contours, including thresholds under doors.
  const floor =
    closed && plan.survey
      ? [
          ...solids({
            ...plan,
            pixels: mask.map((p, i) => (barriers[i] ? 0 : p)),
          }),
          ...solids({ ...plan, pixels: barriers }),
        ]
      : slab;
  for (const [x, y, w, h] of floor) {
    builder.block(
      finish,
      (x + w / 2) * unit - width / 2,
      -0.18,
      (y + h / 2) * unit - depth / 2,
      w * unit,
      0.18,
      h * unit,
      isStone ? "stone" : "wood",
    );
  }
  builder.finish("Slab", house);
  const materialBatches = new Map<string, Batch>();
  for (const o of edits) {
    let [a, b] = dimensions(o);
    let x = o.x * unit - width / 2,
      z = o.y * unit - depth / 2;
    const name = o.kind.replaceAll(" ", "_");
    const batch = materialBatches.get(name) ?? new Batch(palette);
    materialBatches.set(name, batch);
    detail(batch, o.kind, x, z, o.turn, a, b, height);
    if (opening(o)) {
      const area = aperture(plan, o, unit);
      paint(cut, area, true);
      x = (area[0] + area[2] * 0.5) * unit - width / 2;
      z = (area[1] + area[3] * 0.5) * unit - depth / 2;
      a = area[o.turn % 2 ? 3 : 2] * unit;
      b = area[o.turn % 2 ? 2 : 3] * unit;
      if (
        o.kind === "Door" &&
        o.turn % 2 === 0 &&
        Math.abs(z - site.front) < 0.38
      )
        site.entry = x;
    } else if (o.kind !== "Rug") blockers.push(bounds(o, unit));
    for (const [c, u, v, r, w, h, d, round] of parts(o.kind, height)) {
      const glass =
        c === "#9cc2c8" && (isWindow(o.kind) || o.kind === "Shower");
      const panel = opening(o) && c === "#fcfaf4";
      const leaf = o.kind === "Door" && (c === oak || w === 0.04);
      const plush =
        ["Sofa", "Armchair", "Bed"].includes(o.kind) &&
        c !== oak &&
        c !== "#403c35";
      const color = panel ? wall : o.kind === "Timber screen" ? "#b78559" : c;
      const surface = panel
        ? "wall"
        : glass
          ? "glass"
          : plush
            ? "cloth"
            : objectFinish(o.kind, c);
      const vehicle = o.kind === "Car" || o.kind === "SUV";
      const g =
        vehicle && c === "#25282c"
          ? new T.CylinderGeometry(0.325, 0.325, a * w, 24).rotateZ(Math.PI / 2)
          : vehicle || (o.kind === "Tree" && v > 0) || o.kind === "Hedge"
            ? new RoundedBoxGeometry(
                a * w,
                h,
                b * d,
                3,
                Math.min(a * w, h, b * d) * 0.38,
              )
            : round
              ? new T.CylinderGeometry(0.5, 0.45, 1, 16).scale(a * w, h, b * d)
              : plush || o.kind === "Bath"
                ? new RoundedBoxGeometry(a * w, h, b * d, 3, 0.075)
                : !opening(o) &&
                    Math.min(a * w, h, b * d) > 0.035 &&
                    ![
                      "Timber screen",
                      "Limestone panel",
                      "Stairs",
                      "Beam",
                      "Column",
                    ].includes(o.kind)
                  ? new RoundedBoxGeometry(a * w, h, b * d, 1, 0.009)
                  : new T.BoxGeometry(a * w, h, b * d);
      g.translate(u * a, v + h / 2, r * b)
        .rotateY((-o.turn * Math.PI) / 2)
        .translate(x, 0, z);
      if (surface !== "plain")
        projectUV(
          g,
          surface === "cloth" ? 0.48 : 1.6,
          surface === "grain" && h > a * w,
        );
      (leaf ? builder : batch).put(g, color, surface);
    }
  }
  builder.finish("Door_leaf", doors);
  for (const [name, batch] of materialBatches) batch.finish(name, house);
  const walls = solids(cut);
  for (const [x, y, w, h] of walls) {
    const centerX = (x + w / 2) * unit - width / 2;
    const centerZ = (y + h / 2) * unit - depth / 2;
    builder.block(
      wall,
      centerX,
      0,
      centerZ,
      w * unit,
      height,
      h * unit,
      "wall",
    );
    // Follow the cut wall runs so trim stops at door openings.
    builder.block(
      wall,
      centerX,
      0,
      centerZ,
      w * unit + 0.026,
      0.095,
      h * unit + 0.026,
    );
  }
  builder.finish("Walls", house);
  wallShadows(house, height);
  contactShadows(house, width, depth, unit, walls, blockers);
  // A pitched roof only makes sense over a simple rectangle.
  const pitched = roof === "Gable" && coverage > 0.975 && D < 28 && closed;
  if (walls.length) {
    if (pitched) {
      const rise = Math.min(2.1, D * 0.19),
        angle = Math.atan2(rise, D * 0.5);
      const ridge = new T.Shape();
      ridge.moveTo(-D / 2, 0);
      ridge.lineTo(0, rise);
      ridge.lineTo(D / 2, 0);
      ridge.closePath();
      const fill = new T.ExtrudeGeometry(ridge, {
        depth: W,
        bevelEnabled: false,
      })
        .rotateY(Math.PI / 2)
        .translate(x0, height, cz);
      builder.put(projectUV(fill, 2.6), wall, "wall");
      const run = D / 2 + 0.46;
      for (const s of [-1, 1]) {
        const y = height + rise / 2 - (0.46 * Math.tan(angle)) / 2;
        builder.block(
          graphite,
          cx,
          y,
          cz + (s * run) / 2,
          W + 0.9,
          0.15,
          run / Math.cos(angle),
          "plain",
          s * angle,
        );
        const steps = Math.min(150, Math.ceil(W / 0.43));
        for (let k = 0; k <= steps; k++) {
          builder.block(
            "#4e5350",
            cx + (W + 0.84) * (k / steps - 0.5),
            y + 0.15,
            cz + (s * run) / 2,
            0.027,
            0.038,
            run / Math.cos(angle),
            "plain",
            s * angle,
          );
        }
      }
      builder.block(
        "#292e30",
        cx,
        height + rise + 0.11,
        cz,
        W + 0.98,
        0.085,
        0.22,
      );
    } else if (coverage > 0.975) {
      builder.block(
        "#a87349",
        cx,
        height,
        cz,
        W + 0.92,
        0.12,
        D + 0.92,
        "wood",
      );
      builder.block(graphite, cx, height + 0.12, cz, W + 1, 0.085, D + 1);
      builder.block(
        wall,
        cx,
        height + 0.205,
        cz,
        W + 0.98,
        0.28,
        D + 0.98,
        "wall",
      );
      builder.block(
        "#a7a69e",
        cx,
        height + 0.484,
        cz,
        W + 0.66,
        0.015,
        D + 0.66,
        "stone",
      );
    } else {
      for (const [x, y, w, h] of slab) {
        builder.block(
          graphite,
          (x + w / 2) * unit - width / 2,
          height,
          (y + h / 2) * unit - depth / 2,
          w * unit,
          0.12,
          h * unit,
        );
        builder.block(
          wall,
          (x + w / 2) * unit - width / 2,
          height + 0.12,
          (y + h / 2) * unit - depth / 2,
          w * unit,
          0.18,
          h * unit,
          "wall",
        );
      }
    }
    builder.finish("Roof", covers);
  }
  if (site.entry !== null && height > 2.22) {
    const ex = site.entry,
      front = site.front;
    const eave = Math.min(height - 0.12, 2.48);
    builder.block(
      "#b18860",
      ex,
      eave - 0.075,
      front + 0.66,
      2.96,
      0.08,
      1.55,
      "wood",
    );
    builder.block(graphite, ex, eave, front + 0.66, 3, 0.105, 1.57);
    builder.block(
      "#d4d2c6",
      ex,
      -0.18,
      front + 0.76,
      3.14,
      0.18,
      1.59,
      "stone",
    );
    for (let i = 0; i < 9; i++) {
      builder.block(
        "#ab794e",
        ex + 1.37,
        0,
        front + 0.14 + i * 0.145,
        0.1,
        eave - 0.07,
        0.08,
        "grain",
      );
    }
    for (const s of [-1, 1]) {
      builder.block(
        graphite,
        ex + s * 0.92,
        1.38,
        front + 0.045,
        0.13,
        0.32,
        0.11,
      );
      builder.block(
        "#ffe3a1",
        ex + s * 0.92,
        1.45,
        front + 0.056,
        0.138,
        0.185,
        0.12,
        "lit",
      );
    }
    builder.finish("Canopy", porch);
  }
  const collision = { ...cut, pixels: cut.pixels.slice() };
  for (const o of edits) {
    if (isWindow(o.kind)) paint(collision, aperture(plan, o, unit));
    if (!opening(o) && o.kind !== "Rug" && o.kind !== "Stairs")
      paint(collision, bounds(o, unit));
  }
  const start = (near?: { x: number; y: number }) =>
    walkStart(collision, mask, width, [], near);
  return {
    house,
    doors,
    covers,
    porch,
    site,
    closed,
    pitched,
    start,
    collision,
    unit,
    width,
    depth,
    hasWalls: !!walls.length,
  };
}
export function buildHouse(design: Design, palette: Finishes, exterior = true) {
  const list = exterior ? levels(design) : [design];
  // An empty level is a drawing aid, not a full-site slab.
  while (list.length > 1) {
    const last = list[list.length - 1].plan;
    if (
      last.items?.length ||
      last.floor?.includes(1) ||
      last.pixels.includes(1)
    )
      break;
    list.pop();
  }
  const base = buildLevel({ ...design, ...list[0] }, palette);
  let elevation = list[0].height;
  for (let i = 1; i < list.length; i++) {
    const upper = buildLevel({ ...design, ...list[i] }, palette);
    elevation += 0.18;
    for (const group of [upper.house, upper.doors, upper.covers])
      group.position.y = elevation;
    upper.house.name = "Level " + (i + 1);
    base.house.add(upper.house);
    base.doors.add(upper.doors);
    release(upper.porch);
    // Keep the top roof separate so interior exports can omit it.
    release(base.covers);
    base.covers = upper.covers;
    base.pitched = upper.pitched;
    base.hasWalls ||= upper.hasWalls;
    base.site.left = Math.min(base.site.left, upper.site.left);
    base.site.right = Math.max(base.site.right, upper.site.right);
    base.site.front = Math.max(base.site.front, upper.site.front);
    base.site.back = Math.min(base.site.back, upper.site.back);
    elevation += list[i].height;
  }
  return { ...base, elevation };
}
export type House = ReturnType<typeof buildHouse>;
