import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { type Batch } from "./build";
import { type Rect } from "./plan";
import { poolWater, type Kind } from "./objects";
import { randomSequence, surfaceUV, type Surface } from "./materials";
import { contactArea, spans, wallUVs } from "./occlusion";

// The palette is shared between floors. Only cloned materials own the bake.
function applyOcclusion(meshes: T.Mesh[], canvas: HTMLCanvasElement) {
  const ao = new T.CanvasTexture(canvas);
  ao.channel = 1;
  for (const mesh of meshes) {
    const material = (mesh.material as T.MeshStandardMaterial).clone();
    material.aoMap = ao;
    mesh.material = material;
    mesh.userData.ownMaterial = true;
    if (mesh === meshes[0])
      material.addEventListener("dispose", () => ao.dispose());
  }
}

// The second UV set preserves the plaster grain while shading wall junctions.
export function wallShadows(house: T.Group, height: number) {
  const meshes = house.children.filter(
    (mesh): mesh is T.Mesh =>
      mesh instanceof T.Mesh &&
      (mesh.name === "Walls" || mesh.material.name === "wall"),
  );
  if (!meshes.length) return;
  const canvas = document.createElement("canvas");
  const strip = 128;
  canvas.width = strip * spans.length;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "#424242");
  gradient.addColorStop(0.05, "#9d9d9d");
  gradient.addColorStop(0.22, "#e0e0e0");
  gradient.addColorStop(0.49, "white");
  gradient.addColorStop(0.8, "#e9e9e9");
  gradient.addColorStop(0.94, "#999999");
  gradient.addColorStop(1, "#515151");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const [i, span] of spans.entries()) {
    for (const sign of [1, -1]) {
      const edge = (i + (sign < 0 ? 1 : 0)) * strip;
      const size = strip * Math.min(0.5, 0.55 / span);
      const shade = ctx.createLinearGradient(edge, 0, edge + sign * size, 0);
      shade.addColorStop(0, "#000000a0");
      shade.addColorStop(0.2, "#00000052");
      shade.addColorStop(0.55, "#00000024");
      shade.addColorStop(1, "#00000000");
      ctx.fillStyle = shade;
      ctx.fillRect(edge, 0, (sign * strip) / 2, canvas.height);
    }
  }
  for (const mesh of meshes) {
    const uv = wallUVs(mesh.geometry, height, mesh.name === "Walls");
    mesh.geometry.setAttribute("uv1", new T.BufferAttribute(uv, 2));
  }
  applyOcclusion(meshes, canvas);
}

// Bake short contact shadows in plan space. Unlike a screen effect they also
// travel with the exported model and stay fixed when the camera moves.
export function contactShadows(
  house: T.Group,
  width: number,
  depth: number,
  unit: number,
  walls: Rect[],
  objects: Rect[],
) {
  const meshes = house.children.filter(
    (mesh): mesh is T.Mesh =>
      mesh instanceof T.Mesh && (mesh.name === "Slab" || mesh.name === "Rug"),
  );
  if (!meshes.length) return;
  const bounds = new T.Box3();
  for (const { geometry } of meshes) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox!);
  }
  const area = contactArea(
    [
      (bounds.min.x + width / 2) / unit,
      (bounds.min.z + depth / 2) / unit,
      (bounds.max.x - bounds.min.x) / unit,
      (bounds.max.z - bounds.min.z) / unit,
    ],
    [...walls, ...objects],
    unit,
  );
  if (!area) return;
  const { scale } = area;
  const X = (x: number) => (x + width / 2 - area.x) * scale;
  const Z = (z: number) => (z + depth / 2 - area.z) * scale;
  const canvas = document.createElement("canvas");
  canvas.width = area.width;
  canvas.height = area.depth;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  function shade(path: Path2D, blur: number, color: string) {
    ctx.filter = "blur(" + Math.max(0.5, blur * scale) + "px)";
    ctx.fillStyle = color;
    ctx.fill(path);
  }
  const standing = new Path2D();
  for (const [x, z, w, d] of walls)
    standing.rect(
      (x * unit - area.x) * scale,
      (z * unit - area.z) * scale,
      w * unit * scale,
      d * unit * scale,
    );
  shade(standing, 0.2, "#000000a0");
  shade(standing, 0.046, "#00000093");

  // Project the downward faces of the batched furniture. A tabletop blocks
  // diffuse light broadly but only the feet make close contact with the rug.
  const furniture = new Path2D(),
    feet = new Path2D();
  for (const mesh of house.children) {
    if (
      !(mesh instanceof T.Mesh) ||
      ["Walls", "Slab", "Rug", "Frames", "Baseboards"].includes(mesh.name)
    )
      continue;
    const { position: p, normal: n } = mesh.geometry.attributes;
    for (let i = 0; i < p.count; i += 3) {
      if (n.getY(i) > -0.25) continue;
      const y = Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2));
      if (y > 0.95) continue;
      const path = y < 0.07 ? feet : furniture;
      path.moveTo(X(p.getX(i)), Z(p.getZ(i)));
      path.lineTo(X(p.getX(i + 1)), Z(p.getZ(i + 1)));
      path.lineTo(X(p.getX(i + 2)), Z(p.getZ(i + 2)));
      path.closePath();
    }
  }
  furniture.addPath(feet);
  shade(furniture, 0.15, "#00000080");
  shade(feet, 0.032, "#000000c4");
  for (const { geometry } of meshes) {
    const p = geometry.getAttribute("position");
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[2 * i] = X(p.getX(i)) / canvas.width;
      uv[2 * i + 1] = 1 - Z(p.getZ(i)) / canvas.height;
    }
    geometry.setAttribute("uv1", new T.BufferAttribute(uv, 2));
  }
  applyOcclusion(meshes, canvas);
}

// Fine detailing is generated in each object's local frame so it follows edits.
export function detail(
  batch: Batch,
  kind: Kind,
  x: number,
  z: number,
  turn: number,
  a: number,
  b: number,
  height: number,
) {
  const ink = "#2c3431",
    brass = "#b79051",
    ivory = "#f5ecda",
    quartz = "#eae3d6";
  const add = (
    g: T.BufferGeometry,
    color: string,
    surface: Surface = "plain",
  ) => {
    g.rotateY((-turn * Math.PI) / 2).translate(x, 0, z);
    if (surface === "plain" && (color === brass || color === ink))
      surface = "metal";
    if (surface !== "plain" && surface !== "lit")
      surfaceUV(g, surface, surface === "grain");
    batch.put(g, color, surface);
  };
  function block(
    color: string,
    u: number,
    y: number,
    v: number,
    w: number,
    h: number,
    d: number,
    r = 0,
    surface: Surface = "plain",
  ) {
    const geo = r
      ? new RoundedBoxGeometry(w, h, d, 2, r)
      : new T.BoxGeometry(w, h, d);
    add(geo.translate(u, y + h / 2, v), color, surface);
  }
  function cylinder(
    color: string,
    u: number,
    y: number,
    v: number,
    r: number,
    h: number,
    s = r,
    surface: Surface = "plain",
  ) {
    add(
      new T.CylinderGeometry(r, s, h, 16).translate(u, y + h / 2, v),
      color,
      surface,
    );
  }
  function pendant(u: number, v: number) {
    if (height < 2.25) return;
    const base = Math.min(height - 0.3, 1.86);
    cylinder(ink, u, base + 0.14, v, 0.009, height - base - 0.14);
    cylinder(brass, u, base + 0.125, v, 0.038, 0.06);
    cylinder(ink, u, base, v, 0.042, 0.14, 0.155);
    cylinder("#ffdb91", u, base - 0.012, v, 0.13, 0.012, 0.13, "lit");
  }
  function books(u: number, y: number, v: number) {
    for (const [i, color] of ["#805c43", "#ebe0c9", "#577169"].entries()) {
      const w = 0.27 - 0.018 * i;
      block(
        color,
        u + i * 0.008,
        y + i * 0.036,
        v,
        w,
        0.036,
        0.19,
        0.004,
        "cloth",
      );
      block(
        ivory,
        u + i * 0.008,
        y + i * 0.036 + 0.006,
        v + 0.095,
        w - 0.012,
        0.024,
        0.002,
      );
    }
  }
  const teak = "#ae7950",
    linen = "#f7f0dc",
    lagoon = "#397a78";
  if (kind === "Pool") {
    const w = a * poolWater.width,
      d = b * poolWater.depth;
    const side = (a - w) / 2,
      end = (b - d) / 2;
    block("#8b918b", 0, 0, 0, a, 0.135, b, 0, "stone");
    for (const sign of [-1, 1]) {
      const x = (sign * (a - side)) / 2,
        z = (sign * (b - end)) / 2;
      block("#377384", x, 0.135, 0, side, 0.052, d, 0, "ceramic");
      block("#377384", 0, 0.135, z, a, 0.052, end, 0, "ceramic");
      const rows = Math.max(1, Math.round(d / 0.55));
      const cols = Math.max(1, Math.round(a / 0.55));
      for (let i = 0; i < rows; i++)
        block(
          "#e7dfce",
          x,
          0.187,
          ((i + 0.5) * d) / rows - d / 2,
          side,
          0.06,
          d / rows - 0.004,
          0.006,
          "stone",
        );
      for (let i = 0; i < cols; i++)
        block(
          "#e7dfce",
          ((i + 0.5) * a) / cols - a / 2,
          0.187,
          z,
          a / cols - 0.004,
          0.06,
          end,
          0.006,
          "stone",
        );
    }
    if (w > 1.3 && d > 2 && end > 0.075) {
      for (const offset of [-0.25, 0.25]) {
        const x = 0.22 * w + offset,
          z = d / 2 + end / 2;
        cylinder("#c2c9cb", x, 0.247, z, 0.044, 0.02, 0.044, "steel");
        const path = new T.CatmullRomCurve3([
          new T.Vector3(x, 0.25, z),
          new T.Vector3(x, 0.64, z),
          new T.Vector3(x, 0.76, z - 0.13),
          new T.Vector3(x, 0.71, z - 0.27),
          new T.Vector3(x, 0.5, z - 0.34),
          new T.Vector3(x, 0.14, z - 0.34),
        ]);
        add(new T.TubeGeometry(path, 32, 0.021, 12, false), "#dae1e3", "steel");
      }
      block(
        "#b6c1c1",
        0.22 * w,
        0.19,
        d / 2 + end / 2 - 0.34,
        0.51,
        0.028,
        0.08,
        0.01,
        "steel",
      );
    }
    return;
  }
  if (
    kind === "Sun lounger" ||
    kind === "Lounger" ||
    kind === "In-pool lounger"
  ) {
    const wet = kind === "In-pool lounger";
    const frame = wet ? "#edf4f3" : teak;
    const finish = wet ? "ceramic" : "grain";
    const y = wet ? 0.19 : 0.285;
    for (const sign of [-1, 1]) {
      for (const z of [-0.34, 0.36])
        block(
          frame,
          sign * 0.39 * a,
          0,
          z * b,
          0.075 * a,
          y - 0.05,
          0.065 * b,
          0.014,
          finish,
        );
      block(
        frame,
        sign * 0.39 * a,
        y - 0.09,
        0,
        0.095 * a,
        0.075,
        0.97 * b,
        0.012,
        finish,
      );
    }
    for (let i = 0; i < 14; i++)
      block(
        frame,
        0,
        y - 0.035,
        (i - 6.5) * b * 0.069,
        a,
        0.035,
        b * 0.062,
        0.008,
        finish,
      );
    block(linen, 0, y, 0.155 * b, a * 0.91, 0.102, 0.64 * b, 0.045, "cloth");
    const angle = wet ? 0.48 : 0.68;
    const back = (
      color: string,
      rise: number,
      along: number,
      width: number,
      h: number,
      length: number,
      surface: Surface,
    ) =>
      add(
        new RoundedBoxGeometry(width, h, length, 3, 0.04)
          .translate(0, rise, -along * b)
          .rotateX(angle)
          .translate(0, y, -0.16 * b),
        color,
        surface,
      );
    back(frame, -0.015, 0.169, 0.94 * a, 0.04, 0.345 * b, finish);
    back(linen, 0.055, 0.169, 0.91 * a, 0.108, 0.338 * b, "cloth");
    back(lagoon, 0.151, 0.273, 0.72 * a, 0.107, 0.096 * b, "cloth");
    if (!wet) {
      block(
        lagoon,
        0,
        y + 0.102,
        0.33 * b,
        0.92 * a,
        0.022,
        0.18 * b,
        0.01,
        "cloth",
      );
      for (const z of [0.265, 0.395])
        block(
          ivory,
          0,
          y + 0.124,
          z * b,
          0.9 * a,
          0.002,
          0.012 * b,
          0,
          "cloth",
        );
    }
    return;
  }
  if (kind === "Poolside daybed" || kind === "Chaise lounge") {
    const double = kind === "Poolside daybed";
    for (const sign of [-1, 1]) {
      for (const z of [-0.43, 0.43])
        block(
          teak,
          sign * 0.43 * a,
          0,
          z * b,
          0.07 * a,
          0.19,
          0.05 * b,
          0.012,
          "grain",
        );
      if (double) {
        for (const z of [-0.47, 0.47])
          block(
            teak,
            sign * 0.476 * a,
            0,
            z * b,
            0.045 * a,
            1.91,
            0.04 * b,
            0.009,
            "grain",
          );
        block(
          teak,
          sign * 0.476 * a,
          1.9,
          0,
          0.045 * a,
          0.08,
          b,
          0.008,
          "grain",
        );
        block(
          teak,
          0,
          1.9,
          sign * 0.47 * b,
          0.91 * a,
          0.08,
          0.04 * b,
          0.008,
          "grain",
        );
      }
    }
    block(
      teak,
      0,
      0.145,
      0,
      double ? 0.9 * a : a,
      0.145,
      0.95 * b,
      0.029,
      "grain",
    );
    block(
      double ? linen : "#d89974",
      0,
      0.29,
      0,
      (double ? 0.89 : 0.97) * a,
      0.205,
      0.91 * b,
      0.075,
      "cloth",
    );
    if (double) {
      // Sag each fabric panel between the timber supports.
      for (let i = 0; i < 5; i++) {
        const canopy = new T.BoxGeometry(0.92 * a, 0.014, 0.18 * b, 24, 1, 2);
        const p = canopy.attributes.position;
        for (let j = 0; j < p.count; j++)
          p.setY(j, p.getY(j) - 0.092 * (1 - (p.getX(j) / (0.46 * a)) ** 2));
        canopy.computeVertexNormals();
        add(canopy.translate(0, 1.95, (i - 2) * 0.182 * b), linen, "cloth");
      }
      block(
        lagoon,
        0,
        0.495,
        0.31 * b,
        0.9 * a,
        0.028,
        0.195 * b,
        0.012,
        "cloth",
      );
      for (const z of [0.24, 0.38])
        block(ivory, 0, 0.523, z * b, 0.89 * a, 0.003, 0.012 * b, 0, "cloth");
    } else {
      block(
        "#b97050",
        -0.42 * a,
        0.45,
        -0.15 * b,
        0.16 * a,
        0.26,
        0.58 * b,
        0.06,
        "cloth",
      );
    }
    block(
      double ? teak : "#b97050",
      0,
      0.4,
      -0.411 * b,
      0.9 * a,
      0.46,
      0.09 * b,
      0.035,
      double ? "grain" : "cloth",
    );
    for (const sign of double ? [-1, 1] : [0]) {
      add(
        new RoundedBoxGeometry(
          (double ? 0.424 : 0.78) * a,
          0.41,
          0.19,
          4,
          0.085,
        )
          .rotateX(-0.22)
          .translate(sign * 0.218 * a, 0.699, -0.29 * b),
        linen,
        "cloth",
      );
      add(
        new RoundedBoxGeometry(0.32, 0.3, 0.14, 4, 0.066)
          .rotateZ(sign * 0.13)
          .rotateX(-0.3)
          .translate(sign * 0.306 * a, 0.646, -0.188 * b),
        lagoon,
        "cloth",
      );
    }
    return;
  }
  if (
    kind === "Island" ||
    kind === "Counter" ||
    kind === "TV console" ||
    kind === "Wardrobe"
  ) {
    const count = Math.max(2, Math.round(a / 0.54));
    const h = kind === "Wardrobe" ? 1.98 : kind === "TV console" ? 0.48 : 0.88;
    for (let i = 0; i < count; i++) {
      const u = a * ((i + 0.5) / count - 0.5);
      block(
        "#bd9269",
        u,
        0.062,
        b * 0.502,
        a / count - 0.009,
        h - 0.078,
        0.027,
        0.006,
        "grain",
      );
      block(ink, u, h - 0.12, b * 0.505 + 0.022, 0.11, 0.018, 0.022);
    }
    if (kind === "Counter" && a >= 0.8 && b >= 0.42) {
      // Two lidded stoneware jars at the back of the worktop.
      for (const [u, h] of [
        [-0.12, 0.17],
        [0.055, 0.12],
      ]) {
        cylinder(ivory, u, 0.92, -b * 0.26, 0.073, h, 0.074, "ceramic");
        cylinder(
          "#b2865c",
          u,
          0.92 + h,
          -b * 0.26,
          0.075,
          0.018,
          0.075,
          "grain",
        );
      }
    } else if (kind === "Island") {
      // Fluted oak on the seating side, inset between stone waterfall ends.
      const slats = Math.ceil(a / 0.045);
      for (let i = 0; i < slats; i++)
        block(
          "#bb885b",
          a * ((i + 0.5) / slats - 0.5),
          0.06,
          -b / 2 - 0.009,
          (a / slats) * 0.68,
          0.82,
          0.022,
          0.004,
          "grain",
        );
      for (const s of [-1, 1])
        block(
          quartz,
          s * (a / 2 - 0.012),
          0,
          -0.021,
          0.034,
          0.916,
          b + 0.085,
          0.005,
          "quartz",
        );
      block(quartz, 0, 0.875, -b / 2 - 0.032, a, 0.045, 0.065, 0.004, "quartz");
      for (const s of [-1, 1]) pendant(s * a * 0.26, 0);
      cylinder("#bb8560", 0, 0.92, b * 0.11, 0.19, 0.086, 0.1, "ceramic");
      for (let i = 0; i < 6; i++)
        add(
          new T.SphereGeometry(0.056, 8, 6).translate(
            0.107 * Math.sin(i * 1.04),
            1.006,
            b * 0.11 + 0.1 * Math.cos(i * 1.04),
          ),
          i % 2 ? "#c38e36" : "#a1ad57",
        );
    }
  } else if (kind === "Stove") {
    block(ink, 0, 0.925, 0, a * 0.96, 0.012, b * 0.95, 0.005, "ceramic");
    block(ink, 0, 0.15, b / 2, a * 0.89, 0.53, 0.032, 0.012);
    block("#66706e", 0, 0.23, b / 2 + 0.018, a * 0.68, 0.3, 0.01, 0, "glass");
    block(brass, 0, 0.61, b / 2 + 0.04, a * 0.76, 0.023, 0.04);
    for (const u of [-0.32, -0.11, 0.11, 0.32])
      add(
        new T.CylinderGeometry(0.029, 0.029, 0.038, 16)
          .rotateX(Math.PI / 2)
          .translate(u * a, 0.79, b / 2 + 0.015),
        ink,
      );
    if (height > 1.94) {
      block(ink, 0, 1.78, -0.08 * b, a, 0.09, b * 0.84, 0.012, "steel");
      block(
        ink,
        0,
        1.87,
        -0.33 * b,
        a * 0.52,
        height - 1.87,
        b * 0.34,
        0,
        "steel",
      );
      cylinder("#ffedbd", 0, 1.774, 0.08, 0.052, 0.006, 0.052, "lit");
    }
  } else if (kind === "Fridge") {
    block(ink, 0, 0.61, b / 2, a, 0.014, 0.012);
    for (const s of [-1, 1])
      block(ink, s * a * 0.085, 0.78, b / 2 + 0.028, 0.023, 0.71, 0.06, 0.009);
    block(ink, 0, 0.5, b / 2 + 0.028, a * 0.78, 0.024, 0.06, 0.009);
  } else if (kind === "Stool") {
    add(
      new T.TorusGeometry(a * 0.38, 0.011, 8, 32)
        .rotateX(Math.PI / 2)
        .translate(0, 0.22, 0),
      brass,
    );
    block(brass, 0, 0.21, 0, a * 0.76, 0.018, 0.018);
  } else if (kind === "Shower") {
    cylinder(ink, 0, 0.83, -b * 0.4, 0.016, 1.19);
    block(ink, 0, 2, -b * 0.22, 0.03, 0.03, b * 0.38);
    cylinder(ink, 0, 1.96, -b * 0.05, 0.125, 0.04);
    block(brass, 0, 1, -b * 0.39, 0.31, 0.04, 0.05, 0.01);
    cylinder(ink, 0, 0.08, 0, 0.043, 0.003);
  } else if (kind === "Bed") {
    for (const s of [-1, 1])
      add(
        new RoundedBoxGeometry(a * 0.43, 0.27, 0.19, 3, 0.085)
          .rotateX(-0.25)
          .translate(s * a * 0.228, 0.77, -b * 0.34),
        ivory,
        "cloth",
      );
    add(
      new RoundedBoxGeometry(a * 1.01, 0.075, b * 0.22, 2, 0.032).translate(
        0,
        0.66,
        b * 0.34,
      ),
      "#bd906b",
      "cloth",
    );
  } else if (kind === "Bookshelf" && a >= 0.68 && b >= 0.24) {
    books(-a * 0.19, 0.4, 0);
    books(a * 0.2, 1.12, 0);
    for (const level of [2, 4]) {
      for (let i = 0; i < 7; i++) {
        const u = (level === 2 ? a * 0.18 : -a * 0.18) + (i - 3) * 0.039;
        const color = ["#50665d", "#c89d77", ivory, ink][i % 4];
        block(
          color,
          u,
          level * 0.36 + 0.04,
          0,
          0.037,
          0.22 + (i % 3) * 0.03,
          0.18,
          0,
          "cloth",
        );
        block(brass, u, level * 0.36 + 0.08, 0.09, 0.032, 0.005, 0.002);
      }
    }
    cylinder("#b28968", -0.18 * a, 0.76, 0, 0.056, 0.19, 0.092, "ceramic");
  } else if (kind === "Desk" && a >= 1.12 && b >= 0.46) {
    books(a * 0.33, 0.8, -b * 0.16);
    block("#546a5c", -a * 0.34, 0.8, 0.01, 0.22, 0.024, 0.28, 0.008, "cloth");
    block(brass, -a * 0.34 + 0.07, 0.824, 0.01, 0.01, 0.01, 0.14, 0.004);
  } else if (kind === "Dining table") {
    pendant(0, 0);
    cylinder("#ae8463", 0, 0.8, 0, 0.066, 0.206, 0.094, "ceramic");
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        const u = s * a * 0.29,
          v = t * b * 0.3;
        cylinder(ivory, u, 0.8, v, 0.125, 0.014, 0.125, "ceramic");
        cylinder("#e0d6c9", u, 0.814, v, 0.096, 0.014, 0.096, "ceramic");
      }
    }
  } else if (kind === "Sofa") {
    for (const s of [-1, 1]) {
      const cushion = new RoundedBoxGeometry(0.18 * a, 0.39, 0.19, 3, 0.09)
        .rotateX(-0.34)
        .rotateZ(0.08 * s)
        .translate(a * s * 0.29, 0.68, -b * 0.12);
      add(cushion, s === 1 ? ivory : "#c08859", "cloth");
    }
  } else if (kind === "Coffee table") {
    block("#c7b293", -a * 0.2, 0.42, 0.02, a * 0.29, 0.045, 0.22);
    block(ivory, -a * 0.17, 0.465, 0.01, a * 0.27, 0.035, 0.21);
    cylinder("#875d40", a * 0.23, 0.42, 0, 0.084, 0.123, 0.122, "ceramic");
  } else if (kind === "Nightstand") {
    cylinder(ink, 0, 0.52, 0, 0.097, 0.035);
    cylinder(brass, 0, 0.55, 0, 0.022, 0.24);
    cylinder(ivory, 0, 0.72, 0, 0.105, 0.21, 0.14, "lit");
  } else if (kind === "Vanity" && height >= 2.1) {
    if (a >= 0.72 && b >= 0.35) {
      const u = a * 0.37;
      cylinder("#705743", u, 0.775, 0, 0.045, 0.135, 0.045, "ceramic");
      cylinder(brass, u, 0.91, 0, 0.016, 0.034);
      block(brass, u - 0.018, 0.944, 0, 0.064, 0.012, 0.02, 0.005);
      for (const i of [0, 1])
        block(
          i ? ivory : "#91a296",
          -u,
          0.775 + i * 0.064,
          0,
          Math.min(a * 0.2, 0.24),
          0.064,
          0.28,
          0.028,
          "cloth",
        );
    }
    const radius = Math.min(a * 0.35, 0.46);
    for (const [r, offset, color] of [
      [radius, 0.03, brass],
      [radius - 0.018, 0.047, "#bbcccd"],
    ] as const) {
      add(
        new T.CylinderGeometry(r, r, 0.02, 48)
          .rotateX(Math.PI / 2)
          .translate(0, 1.56, -b / 2 + offset),
        color,
        "metal",
      );
    }
    for (const side of [-1, 1]) {
      const u = side * a * 0.43;
      cylinder(brass, u, 1.32, -b / 2 + 0.06, 0.041, 0.06);
      cylinder(ivory, u, 1.38, -b / 2 + 0.06, 0.038, 0.34, 0.038, "lit");
    }
  } else if (kind === "Sink") {
    cylinder(ink, 0, 1.125, -b * 0.34, 0.023, 0.115);
    block(ink, 0, 1.21, -b * 0.24, 0.04, 0.035, 0.2);
  } else if (kind === "Plant") {
    const rand = randomSequence(6712);
    for (let i = 0; i < 18; i++) {
      const angle = i * 2.4;
      const h = 0.43 + rand() * 0.56;
      const off = a * (0.15 + rand() * 0.35);
      const geo = new T.SphereGeometry(1, 8, 6)
        .scale(a * 0.12, h * 0.39, b * 0.038)
        .rotateX(-0.56)
        .translate(0, 0.52 + h * 0.52, -off)
        .rotateY(angle);
      add(geo, i % 2 ? "#54703e" : "#849954");
    }
  } else if (kind === "Rug") {
    const trim = "#89745d";
    for (const s of [-1, 1]) {
      block(trim, 0, 0.015, b * s * 0.45, 0.92 * a, 0.0015, 0.012, 0, "cloth");
      block(trim, s * 0.46 * a, 0.015, 0, 0.012, 0.0015, 0.9 * b, 0, "cloth");
    }
  }
}
