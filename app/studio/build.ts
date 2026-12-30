import * as T from "three";
import { addWater } from "./pool";
import { contactShadows, detail, wallShadows } from "./interior";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { type Surface, Finishes, surfaceUV } from "./materials";
import { floorSurface, wallSurface } from "./floors";
import {
  bounds,
  isConnection,
  isPoolSeat,
  opening,
  parts,
  dimensions,
  type Item,
  type Kind,
} from "./objects";
import { paint, type Plan, type Rect } from "./plan";
import { walkStart } from "./footprint";
import { walkSpace, type Door } from "./walk";
import { region, shell } from "./architecture";
import { structure } from "./structure";
import { buildOpening } from "./joinery";
import {
  buildGuard,
  buildLadder,
  buildStair,
  slabOpening,
  stairFlight,
  slabThickness,
  stairVoid,
} from "./stairs";
import { servedLevels, type Stack } from "./levels";
import { bakeLighting } from "./lighting";
import { roomLighting } from "./lightmap";
import {
  reserveApproach,
  reserveExit,
  reserveObjects,
  type Site,
} from "./site";
import { frontPorch, grounds, yardAreas } from "./yard";

export type Roof = "Flat" | "Gable";
export type Design = Stack & {
  width: number;
  roof: Roof;
};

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
  triangles(color: string, positions: number[], surface: Surface = "plain") {
    if (!positions.length) return;
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    g.setAttribute(
      "uv",
      new T.BufferAttribute(
        new Float32Array(g.attributes.position.count * 2),
        2,
      ),
    );
    this.put(surfaceUV(g, surface), color, surface);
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
      surfaceUV(g, surface, surface === "grain" && h > w);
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
  if (kind === "Path light" && color === "#ffe9bc") return "outdoorLit";
  if (kind === "Lounger" && color !== "#a16c47" && color !== "#403c35")
    return "cloth";
  if (kind === "Elevator") {
    if (color === "#ffe9bc") return "lit";
    if (color === "#d9d5ca") return "wall";
    return color === "#403c35" ? "metal" : "steel";
  }
  if (color === "#a16c47") return "grain";
  if (color === "#403c35" || color === "#b79051") return "metal";
  if (kind === "Column" || kind === "Round column") return "concrete";
  if (kind === "Shower" && color === "#fcfaf4") return "tile";
  if (["Island", "Counter", "Sink"].includes(kind) && color === "#eae3d6")
    return "quartz";
  if (kind === "Sink" && color === "#9cc2c8") return "steel";
  if (kind === "Limestone panel") return "stone";
  if (kind === "Ottoman" || kind === "Rug" || kind === "Office chair")
    return "cloth";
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
  if (kind === "Oven" || kind === "Dishwasher") return "steel";
  if (["Fridge", "Washer", "Dresser"].includes(kind)) return "paint";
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

// Keep both rails inside the drawn stair width. Posts sit on the treads,
// while the sloping wood cap follows the finished floor-to-floor rise.
function stairRails(
  batch: Batch,
  o: Item,
  x: number,
  z: number,
  height: number,
) {
  const { width, run, risers, rise, tread, riser } = stairFlight(
    o,
    height,
    true,
  );
  if (width < 0.46 || tread < 0.08) return;
  const angle = (-o.turn * Math.PI) / 2;
  const slope = Math.atan2(rise, run);
  const length = Math.hypot(run, rise);
  for (const side of [-1, 1]) {
    const edge = (width / 2 - 0.084) * side;
    const cap = new T.BoxGeometry(0.052, 0.055, length - 0.07)
      .rotateX(slope)
      .translate(edge, 0.985 + rise / 2, 0)
      .rotateY(angle)
      .translate(x, 0, z);
    batch.put(surfaceUV(cap, "grain"), "#a16c47", "grain");
    for (let i = 0; i < risers; i++) {
      const offset = run / 2 - (i + 0.5) * tread;
      batch.block(
        "#403c35",
        x + edge * Math.cos(angle) + offset * Math.sin(angle),
        (i + 1) * riser,
        z - edge * Math.sin(angle) + offset * Math.cos(angle),
        0.027,
        0.97 - riser / 2,
        0.027,
        "metal",
      );
    }
  }
}

function buildLevel(
  { plan, width, height, finish, wall, roof }: Design,
  palette: Finishes,
  below: Plan | undefined,
  connected: boolean,
) {
  const layout = structure(plan, width, height, below);
  const {
    unit,
    mask,
    closed,
    coverage,
    walls,
    trim,
    cuts,
    floor,
    support,
    warnings,
  } = layout;
  const depth = plan.h * unit;
  const [left, back, sx, sz] = layout.site;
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
    reserved: [],
    exits: [],
  };
  const house = new T.Group(),
    covers = new T.Group(),
    doors = new T.Group(),
    porch = new T.Group();
  const builder = new Batch(palette);
  const hinges: { door: Door; pivot: T.Group }[] = [];
  const blockers: Rect[] = [];
  const edits = plan.items ?? [];
  const graphite = "#373c3a";
  const surface = (rects: Rect[], lo: number, hi: number) =>
    shell(rects, lo, hi, [], unit, width, depth);
  builder.triangles(
    finish,
    surface(floor, -slabThickness, 0),
    floorSurface(finish),
  );
  builder.finish("Slab", house);
  builder.triangles(
    wall,
    shell(walls, 0, height, cuts, unit, width, depth),
    wallSurface(wall),
  );
  builder.finish("Walls", house);
  builder.triangles(wall, surface(trim, 0, 0.095), "paint");
  builder.finish("Baseboards", house);
  for (const {
    item: o,
    rect: [left, top, w, d],
  } of cuts) {
    const x = (left + w / 2) * unit - width / 2,
      z = (top + d / 2) * unit - depth / 2;
    const vertical = o.turn % 2;
    const hinge = buildOpening(
      builder,
      palette,
      doors,
      o,
      x,
      z,
      (vertical ? d : w) * unit,
      (vertical ? w : d) * unit,
      height,
    );
    if (hinge) hinges.push(hinge);
    if (o.kind === "Door")
      reserveExit(site, x, z, (vertical ? d : w) * unit, !!vertical);
  }
  reserveObjects(site, edits, unit, width, depth);
  builder.finish("Frames", house);
  for (const o of below?.items ?? []) {
    if (o.kind === "Stairs" || o.kind === "Ladder")
      buildGuard(builder, o, o.x * unit - width / 2, o.y * unit - depth / 2);
  }
  builder.finish("Landing_rails", house);
  const materialBatches = new Map<string, Batch>();
  for (const o of edits) {
    if (opening(o)) continue;
    if (!below && plan.yard && palette.textured && o.kind === "Tree") continue;
    const [a, b] = dimensions(o);
    const x = o.x * unit - width / 2,
      z = o.y * unit - depth / 2;
    const name = o.kind.replaceAll(" ", "_");
    const batch = materialBatches.get(name) ?? new Batch(palette);
    materialBatches.set(name, batch);
    if (o.kind === "Ladder") {
      buildLadder(batch, o, x, z, height + (connected ? slabThickness : 0));
      if (!connected) warnings.add("Add a floor above to connect the levels.");
      continue;
    }
    if (o.kind === "Elevator") {
      if (!connected && !below?.items?.includes(o))
        warnings.add("Add a floor above to connect the levels.");
      if (connected)
        batch.triangles(
          "#d9d5ca",
          surface([slabOpening(o, unit)], height, height + slabThickness),
          "wall",
        );
    }
    if (o.kind === "Stairs") {
      buildStair(batch, o, x, z, height, connected);
      if (connected) stairRails(batch, o, x, z, height);
      const { warning } = stairFlight(o, height, connected);
      if (warning) warnings.add(warning);
      continue;
    }
    detail(batch, o.kind, x, z, o.turn, a, b, height);
    if (o.kind !== "Rug") blockers.push(bounds(o, unit));
    if (o.kind === "Pool") {
      addWater(house, x, z, a, b, o.turn);
      continue;
    }
    if (isPoolSeat(o.kind) || o.kind === "Lounger") continue;
    for (const [c, u, v, r, w, h, d, round] of parts(o.kind, height)) {
      const glass = c === "#9cc2c8" && o.kind === "Shower";
      const plush =
        ["Sofa", "Armchair", "Bed"].includes(o.kind) &&
        c !== "#a16c47" &&
        c !== "#403c35";
      const color = o.kind === "Timber screen" ? "#b78559" : c;
      const surface = glass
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
                : Math.min(a * w, h, b * d) > 0.035 &&
                    ![
                      "Timber screen",
                      "Limestone panel",
                      "Elevator",
                      "Beam",
                      "Column",
                    ].includes(o.kind)
                  ? new RoundedBoxGeometry(a * w, h, b * d, 1, 0.009)
                  : new T.BoxGeometry(a * w, h, b * d);
      g.translate(u * a, v + h / 2, r * b)
        .rotateY((-o.turn * Math.PI) / 2)
        .translate(x, 0, z);
      if (surface !== "plain")
        surfaceUV(g, surface, surface === "grain" && h > a * w);
      batch.put(g, color, surface);
    }
  }

  for (const [name, batch] of materialBatches) batch.finish(name, house);
  wallShadows(house, height);
  contactShadows(house, width, depth, unit, layout.standing, blockers);
  // A pitched roof only makes sense over a simple rectangle.
  const rectangular = coverage > 1 - 1e-7;
  const pitched =
    !connected && roof === "Gable" && rectangular && D < 28 && closed;
  if (walls.length && (closed || plan.floor)) {
    if (connected) {
      // Walk previews isolate one storey. Keep its intermediate ceiling
      // open at the same stair positions as the upper slab in the full stack.
      const wells = edits.filter(isConnection).map((o) => slabOpening(o, unit));
      builder.triangles(
        wall,
        surface(region(support, wells), height, height + slabThickness),
        "wall",
      );
    } else if (pitched) {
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
      builder.put(surfaceUV(fill, "wall"), wall, "wall");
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
    } else if (rectangular) {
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
        height + 0.485,
        cz,
        W + 0.66,
        0.015,
        D + 0.66,
        "stone",
      );
    } else {
      builder.triangles(graphite, surface(support, height, height + 0.12));
      builder.triangles(
        wall,
        surface(support, height + 0.12, height + 0.3),
        "wall",
      );
    }
    builder.finish("Roof", covers);
  }
  let landing: Rect | undefined;
  const porchRect = !below ? frontPorch(layout, height) : undefined;
  if (porchRect && site.entry !== null) {
    const ex = site.entry,
      front = site.front;
    const eave = Math.min(height - 0.12, 2.48);
    landing = [
      porchRect[0] * unit - width / 2,
      front,
      porchRect[2] * unit,
      porchRect[3] * unit,
    ];
    builder.block(
      "#b18860",
      ex,
      eave - 0.08,
      front + 0.77,
      2.96,
      0.08,
      1.54,
      "wood",
    );
    builder.block(graphite, ex, eave, front + 0.78, 3, 0.105, 1.56);
    builder.block(
      "#d4d2c6",
      ex,
      -slabThickness,
      front + landing[3] / 2,
      landing[2],
      slabThickness,
      landing[3],
      "stone",
    );
    for (let i = 0; i < 9; i++) {
      builder.block(
        "#ab794e",
        ex + 1.37,
        0,
        front + 0.14 + i * 0.145,
        0.1,
        eave - 0.08,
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
        "outdoorLit",
      );
    }
    builder.finish("Canopy", porch);
  }
  const lighting = [
    roomLighting(house, width, depth, bakeLighting(layout, plan, height)),
  ];
  const yard =
    !below && plan.yard ? yardAreas(plan, support, porchRect) : undefined;
  let plot: Site | undefined;
  if (yard) {
    plot = {
      left: -width / 2,
      right: width / 2,
      back: -depth / 2,
      front: depth / 2,
      entry: null,
      exits: [...site.exits],
      reserved: [[-width / 2, -depth / 2, width, depth]],
    };
    reserveObjects(plot, edits, unit, width, depth);
    for (const [kind, rects] of yard) {
      if (kind === "Driveway" || kind === "Path")
        for (const [x, z, w, d] of rects)
          reserveApproach(plot, [
            x * unit - width / 2,
            z * unit - depth / 2,
            w * unit,
            d * unit,
          ]);
      const { color, surface: finish } = grounds[kind];
      builder.triangles(color, surface(rects, -slabThickness, 0), finish);
      builder.finish("Yard_" + kind.replaceAll(" ", "_"), house);
    }
  }
  const collision = { ...plan, pixels: layout.collision };
  for (const o of edits) {
    if (!opening(o) && o.kind !== "Rug") paint(collision, bounds(o, unit));
  }
  const start = () =>
    walkStart(
      collision,
      yard ? new Uint8Array(mask.length).fill(1) : mask,
      width,
      [],
    );
  return {
    lighting,
    warnings,
    house,
    doors,
    covers,
    porch,
    site,
    plot,
    planting:
      yard && palette.textured
        ? {
            beds: yard.get("Flower bed") ?? [],
            trees: edits.filter((o) => o.kind === "Tree"),
            lights: edits.filter((o) => o.kind === "Path light"),
          }
        : undefined,
    closed,
    pitched,
    start,
    hinges,
    blocked: layout.blocked,
    navigation: () => walkSpace(layout, plan, height, landing),
    unit,
    width,
    depth,
    hasWalls: !!walls.length,
  };
}
export function buildHouse(design: Design, palette: Finishes, exterior = true) {
  const stack = servedLevels(design);
  const index = exterior ? 0 : (design.active ?? 0);
  const list = exterior ? stack : [stack[index]];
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
  const base = buildLevel(
    { ...design, ...list[0] },
    palette,
    stack[index - 1]?.plan,
    !!stack[index + 1],
  );
  const floorElevation = stack
    .slice(0, index)
    .reduce((sum, level) => sum + level.height + slabThickness, 0);
  // Isolated upper floors still need the flight arriving at the opening.
  // In the full building, the storey below already owns this geometry.
  const lower = stack[index - 1];
  const context = new T.Group();
  if (
    lower?.plan.items?.some((o) => o.kind === "Stairs" || o.kind === "Ladder")
  ) {
    const flight = new Batch(palette);
    for (const o of lower.plan.items ?? []) {
      if (o.kind === "Ladder")
        buildLadder(
          flight,
          o,
          o.x * base.unit - base.width / 2,
          o.y * base.unit - base.depth / 2,
          lower.height + slabThickness,
        );
      if (o.kind !== "Stairs") continue;
      stairRails(
        flight,
        o,
        o.x * base.unit - base.width / 2,
        o.y * base.unit - base.depth / 2,
        lower.height,
      );
      buildStair(
        flight,
        o,
        o.x * base.unit - base.width / 2,
        o.y * base.unit - base.depth / 2,
        lower.height,
        true,
      );
    }
    flight.finish("Incoming_stairs", context);
    // Include the landing seen through the stairwell, without adding another
    // storey to the active-floor export or stretching the ground up to it.
    const lowerLevel = structure(
      lower.plan,
      design.width,
      lower.height,
      stack[index - 2]?.plan,
    );
    const wells = (lower.plan.items ?? [])
      .filter((o) => o.kind === "Stairs" || o.kind === "Ladder")
      .map((o) => stairVoid(o, base.unit));
    // Show the floor directly through the wells without a second floating
    // slab around the isolated upper-floor model.
    const beneath = region(wells, region(wells, lowerLevel.floor));
    flight.triangles(
      lower.finish,
      shell(beneath, -slabThickness, 0, [], base.unit, base.width, base.depth),
      floorSurface(lower.finish),
    );
    flight.finish("Lower_floor", context);
    context.position.y = -lower.height - slabThickness;
  }
  let elevation = list[0].height;
  for (let i = 1; i < list.length; i++) {
    const upper = buildLevel(
      { ...design, ...list[i] },
      palette,
      list[i - 1].plan,
      !!list[i + 1],
    );
    upper.warnings.forEach((message) => base.warnings.add(message));
    elevation += slabThickness;
    for (const group of [upper.house, upper.doors, upper.covers])
      group.position.y = elevation;
    upper.house.name = "Level " + (i + 1);
    base.house.add(upper.house);
    base.lighting.push(...upper.lighting);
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
  return { ...base, elevation, floorElevation, context };
}
export type House = ReturnType<typeof buildHouse>;
