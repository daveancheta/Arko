import * as T from "three";
import { Batch, type House } from "./build";
import { dimensions } from "./objects";
import { randomSequence, Finishes, surfaceUV } from "./materials";
import { available, perimeter, streetCentre, type Site } from "./site";

export type Landscape = "Neighborhood" | "Woodland" | "Studio";

// Designed planting belongs to the exportable model. The generated backdrop
// can be switched off independently, including in the Studio setting.
export function plantYard(model: House, palette: Finishes) {
  const { planting, unit, width, depth } = model;
  if (!planting) return;
  const lights = new Garden();
  if (planting.lights.length) {
    lights.pathLights(
      planting.lights.map((o) => [
        o.x * unit - width / 2,
        o.y * unit - depth / 2,
      ]),
    );
    lights.position.y = 0.18;
    model.context.add(lights);
  }
  if (!(planting.trees.length || planting.beds.length)) return lights.pools;
  const group = new T.Group();
  group.name = "Planting";
  group.position.y = 0.18;
  const batch = new Batch(palette);
  const plants = new Planting(batch);
  for (const tree of planting.trees) {
    const h = Math.min(...dimensions(tree)) * 1.45;
    plants.tree(
      tree.x * unit - width / 2,
      tree.y * unit - depth / 2,
      h,
      planting.trees.length > 12,
    );
  }
  // Limit the density on large lots while distributing blooms across beds.
  const area = planting.beds.reduce(
    (sum, [, , w, d]) => sum + w * d * unit * unit,
    0,
  );
  const spacing = Math.max(0.5, Math.sqrt(area / 110));
  let budget = 140;
  for (const [x, z, w, d] of planting.beds) {
    const a = Math.max(1, Math.round((w * unit) / spacing));
    const b = Math.max(1, Math.round((d * unit) / spacing));
    const r = Math.min((w * unit) / a, (d * unit) / b, 0.7) * 0.55;
    for (let i = 0; i < a && budget; i++) {
      for (let j = 0; j < b && budget; j++) {
        const u = (x + (w * (i + 0.5)) / a) * unit - width / 2;
        const v = (z + (d * (j + 0.5)) / b) * unit - depth / 2;
        if (budget % 4 === 0) plants.hedge(u, v, r * 0.78);
        plants.flowers(u, v, r, (i + j) % 3 !== 0);
        budget--;
      }
    }
  }
  plants.finish(group, leaves(), true);
  batch.finish("Trunks", group);
  model.house.add(group);
  return lights.pools;
}

// Keep the grass texture at its physical scale. A coarse second layer of
// colour breaks up repetition, with more samples close to the building.
function lawn(site: Site, finishes: Finishes, group: T.Group) {
  const { left, right, back, front } = site;
  const n = 104,
    rand = randomSequence(409);
  const g = new T.PlaneGeometry(1, 1, n, n).rotateX(-Math.PI / 2);
  const pos = g.getAttribute("position");
  const colors = [];
  function axis(i: number, lo: number, hi: number) {
    const t = (i - n / 2) / (n / 2);
    return (
      (lo + hi) / 2 +
      t * ((hi - lo) / 2 + 8 + 28 * t * t + 850 * Math.pow(t, 32))
    );
  }
  for (let i = 0; i < pos.count; i++) {
    const x = axis(i % (n + 1), left, right),
      z = axis(Math.floor(i / (n + 1)), back, front);
    pos.setXYZ(i, x, -0.18, z);
    const dist = Math.hypot(
      Math.max(0, left - x, x - right),
      Math.max(0, back - z, z - front),
    );
    const patch =
      0.48 +
      0.19 * Math.sin(0.79 * x + 0.26 * z) +
      0.14 * Math.sin(1.3 * z - 0.2 * x) +
      0.1 * Math.sin(2.2 * x + z) +
      0.19 * (rand() - 0.5);
    const c = new T.Color("#536d42").lerp(new T.Color("#91a459"), patch);
    c.multiplyScalar(
      (0.58 + 0.42 * Math.min(dist, 1)) * (1 - 0.33 * Math.min(1, dist / 16)),
    );
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const m = finishes.get("#ffffff", "grass").clone();
  m.vertexColors = true;
  const ground = new T.Mesh(surfaceUV(g, "grass"), m);
  ground.name = "Lawn";
  ground.receiveShadow = true;
  ground.userData.ownMaterial = true;
  group.add(ground);
}

// A branching spray with transparent gaps. Each canopy uses layers at different
// angles and depths, so its silhouette and dappled shadows change as you orbit.
function leaves() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!,
    rand = randomSequence(612);
  for (let j = 0; j < 32; j++) {
    const a = j * 2.39996;
    const r = 35 + rand() * 78;
    const endX = 128 + r * Math.sin(a),
      endY = 128 + r * Math.cos(a);
    ctx.strokeStyle = "#a29b80";
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    for (let k = 1; k <= 11; k++) {
      const u = k / 11;
      const x = 128 + u * (endX - 128),
        y = 128 + u * (endY - 128);
      const g = Math.round(139 + rand() * 75 + u * 40);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-a + (k % 2 ? 1 : -1) * (0.58 + rand() * 0.45));
      ctx.fillStyle = "rgb(" + g + "," + g + "," + (g - 15) + ")";
      ctx.beginPath();
      ctx.ellipse(0, 6, 2 + rand() * 3, 6 + rand() * 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

class Planting {
  private branchPositions: number[] = [];
  private branchNormals: number[] = [];
  private branchUVs: number[] = [];
  private branchColors: number[] = [];
  private verts: number[] = [];
  private tints: number[] = [];
  private normals: number[] = [];
  private shadows: number[] = [];
  constructor(
    private builder: Batch,
    private rand = randomSequence(88),
  ) {}

  private leaf(
    x: number,
    y: number,
    z: number,
    width: number,
    h: number,
    a: number,
    c: T.Color,
    lift: number,
  ) {
    const dx = width * Math.sin(a),
      dz = width * Math.cos(a);
    const bend = h * (0.28 + this.rand() * 0.45);
    this.verts.push(
      x - dx,
      y,
      z - dz,
      x + dx,
      y,
      z + dz,
      x - Math.cos(a) * bend,
      y + h,
      z + Math.sin(a) * bend,
    );
    const normal = new T.Vector3(-Math.cos(a), lift, Math.sin(a)).normalize();
    for (const f of [0.8, 0.92, 1.15]) {
      this.tints.push(c.r * f, c.g * f, c.b * f);
      this.normals.push(normal.x, normal.y, normal.z);
    }
  }

  private shadow(x: number, z: number, r: number) {
    this.shadows.push(x, z, r);
  }
  private stem(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    r: number,
  ) {
    const v = new T.Vector3(dx, dy, dz);
    const g = new T.CylinderGeometry(r * 0.43, r, v.length(), 7, 4);
    const points = g.getAttribute("position");
    for (let i = 0; i < points.count; i++) {
      const t = points.getY(i) / v.length() + 0.5;
      const bow = Math.sin(Math.PI * t) * r * (Math.abs(dx) < 0.1 ? 0.18 : 0.7);
      points.setX(i, points.getX(i) + bow * Math.sin(x + t * 4));
      points.setZ(i, points.getZ(i) + bow * Math.cos(z + t * 3));
    }
    g.computeVertexNormals();
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        v.normalize(),
      ),
    );
    g.translate(x + dx * 0.5, y + dy * 0.5, z + dz * 0.5);
    this.builder.put(surfaceUV(g, "grain", true), "#655549", "grain");
  }
  private spray(
    x: number,
    y: number,
    z: number,
    r: number,
    count: number,
    color: string,
  ) {
    const rand = this.rand;
    const base = new T.Color(color);
    const countLayers = count >= 100 ? 25 : count >= 50 ? 13 : 9;
    for (let j = 0; j < countLayers; j++) {
      const a = j * 2.4 + rand() * 0.8,
        up = rand() * 1.8 - 0.74;
      const spread =
        Math.sqrt(Math.max(0, 1 - up * up)) * r * (0.24 + rand() * 0.48);
      const cx = x + spread * Math.cos(a),
        cy = y + r * up * 0.59,
        cz = z + spread * Math.sin(a);
      const pitch = 0.78 + rand() * 1.8;
      const scale = r * (0.41 + rand() * 0.34);
      const c = base.clone().multiplyScalar(0.95 + up * 0.31 + rand() * 0.61);
      const u = new T.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(
        scale,
      );
      const v = new T.Vector3(
        Math.cos(a) * Math.cos(pitch),
        Math.sin(pitch),
        Math.sin(a) * Math.cos(pitch),
      ).multiplyScalar(scale);
      const normal = new T.Vector3(
        Math.cos(a),
        0.96 + up * 0.4,
        Math.sin(a),
      ).normalize();
      for (const [m, n] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        this.branchPositions.push(
          cx + m * u.x + n * v.x,
          cy + n * v.y,
          cz + m * u.z + n * v.z,
        );
        this.branchNormals.push(normal.x, normal.y, normal.z);
        this.branchUVs.push((m + 1) / 2, (n + 1) / 2);
        const intensity = n > 0 ? 1.22 : 0.85;
        this.branchColors.push(
          c.r * intensity,
          c.g * intensity,
          c.b * intensity,
        );
      }
    }
  }
  tree(x: number, z: number, h: number, far = false) {
    const rand = this.rand;
    const palette = [
      "#637d4f",
      "#879855",
      "#426947",
      "#7b954f",
      "#819861",
      "#527857",
    ];
    const offset = Math.floor(rand() * palette.length);
    const trunk = h * 0.49;
    this.stem(x, -0.19, z, 0.08, trunk + 0.2, 0.08, h * 0.024);
    this.shadow(x, z, h * 0.57);
    const n = far ? 7 : 13;
    for (let k = 0; k < n; k++) {
      const a = k * 2.4 + rand() * 0.43;
      const reach = h * (0.26 - (0.19 * k) / n) * (0.64 + rand() * 0.4);
      const dx = Math.cos(a) * reach,
        dz = Math.sin(a) * reach;
      const y = h * (0.16 + (0.29 * k) / n),
        dy = h * (0.18 + (0.21 * k) / n + rand() * 0.12);
      this.stem(x, y, z, dx, dy, dz, h * 0.011);
      this.spray(
        x + dx,
        y + dy,
        z + dz,
        h * (0.19 + rand() * 0.082),
        far ? 32 : 125,
        palette[(offset + (k % 3)) % palette.length],
      );
    }
  }
  hedge(x: number, z: number, r: number) {
    this.spray(
      x,
      r * 0.45 - 0.16,
      z,
      r,
      64,
      this.rand() > 0.5 ? "#739453" : "#487650",
    );
    this.shadow(x, z, r * 1.5);
  }
  tuft(x: number, z: number, r: number) {
    const rand = this.rand;
    const base = new T.Color(rand() < 0.4 ? "#b7bf78" : "#739960");
    for (let j = 0; j < 34; j++) {
      const a = rand() * Math.PI * 2;
      const reach = r * rand() * 0.6;
      this.leaf(
        x + Math.sin(a) * reach,
        -0.175,
        z + Math.cos(a) * reach,
        0.009 + r * 0.032,
        r * (0.42 + rand() * 0.83),
        a + Math.PI / 2,
        base.clone().multiplyScalar(0.75 + rand() * 0.55),
        0.54,
      );
    }
  }
  // Combine stems, petals and leaves into the existing vertex-colour batch.
  private face(a: T.Vector3, b: T.Vector3, c: T.Vector3, tint: T.Color) {
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    if (normal.y < 0) normal.negate();
    for (const p of [a, b, c]) {
      this.verts.push(p.x, p.y, p.z);
      this.normals.push(normal.x, normal.y, normal.z);
      this.tints.push(tint.r, tint.g, tint.b);
    }
  }
  flowers(x: number, z: number, r: number, lavender: boolean) {
    const rand = this.rand;
    this.tuft(x, z, r * 0.63);
    const stem = new T.Color("#679053");
    const bloom = new T.Color(lavender ? "#b094ea" : "#fff4df");
    for (let i = 0; i < 13; i++) {
      const angle = i * 2.4,
        length = r * Math.sqrt(rand()) * 0.65;
      const dx = Math.sin(angle) * length,
        dz = Math.cos(angle) * length;
      const tip = new T.Vector3(
        x + dx,
        -0.175 + r * (0.75 + rand() * 0.58),
        z + dz,
      );
      const foot = new T.Vector3(x + dx * 0.45, -0.17, z + dz * 0.45);
      this.face(foot, foot.clone().addScalar(0.005), tip, stem);
      const color = bloom.clone().multiplyScalar(0.68 + rand() * 0.68);
      if (lavender) {
        for (let j = 0; j < 4; j++) {
          const p = tip
            .clone()
            .add(new T.Vector3(dx * j * 0.035, j * 0.029, dz * j * 0.035));
          const w = 0.027 - j * 0.003;
          const a = p.clone().add(new T.Vector3(w, 0, 0)),
            b = p.clone().add(new T.Vector3(-w, 0, 0));
          const c = p.clone().add(new T.Vector3(0, 0.057, 0));
          this.face(a, b, c, color);
          this.face(
            p.clone().add(new T.Vector3(0, 0, w)),
            c,
            p.clone().add(new T.Vector3(0, 0, -w)),
            color,
          );
        }
      } else {
        const point = (a: number) =>
          new T.Vector3(
            tip.x + 0.038 * Math.sin(a),
            tip.y + 0.01 + Math.sin(a * 2) * 0.012,
            tip.z + 0.038 * Math.cos(a),
          );
        for (let j = 0; j < 6; j++)
          this.face(tip, point(j * 1.047), point(j * 1.047 + 0.94), color);
      }
    }
  }
  rock(x: number, z: number, r: number) {
    const g = new T.DodecahedronGeometry(1, 0)
      .scale(r, r * 0.63, r * 0.75)
      .rotateY(6 * this.rand())
      .translate(x, -0.15, z);
    this.builder.put(
      surfaceUV(g, "stone"),
      this.rand() > 0.45 ? "#918d7d" : "#b0a897",
      "stone",
    );
    this.shadow(x, z, r * 1.7);
  }
  // Broadleaf understorey at the far edge of the lawn. These share the
  // near shrubs' atlas and don't need individual trunks or draw calls.
  thicket(x: number, z: number, r: number) {
    this.spray(x, r * 0.53, z, r, 52, "#476c4b");
    this.spray(x - 0.6 * r, r * 0.22, z + 0.5 * r, r * 0.73, 32, "#738a45");
    this.shadow(x, z, r * 1.6);
  }
  distant(x: number, z: number, r: number) {
    this.spray(
      x,
      r * 0.55,
      z,
      r,
      52,
      this.rand() < 0.5 ? "#5a764f" : "#42634c",
    );
    this.spray(x + r * 0.36, r * 0.25, z - r * 0.36, r * 0.86, 32, "#416341");
  }
  finish(group: T.Group, map: T.CanvasTexture, owner = false) {
    const cards = new T.BufferGeometry();
    cards.setAttribute(
      "position",
      new T.Float32BufferAttribute(this.branchPositions, 3),
    );
    cards.setAttribute(
      "normal",
      new T.Float32BufferAttribute(this.branchNormals, 3),
    );
    cards.setAttribute(
      "color",
      new T.Float32BufferAttribute(this.branchColors, 3),
    );
    cards.setAttribute("uv", new T.Float32BufferAttribute(this.branchUVs, 2));

    const canopy = new T.Mesh(
      cards,
      new T.MeshLambertMaterial({
        map,
        vertexColors: true,
        side: T.DoubleSide,
        alphaTest: 0.31,
        alphaToCoverage: true,
      }),
    );
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    canopy.userData.ownMaterial = true;
    if (owner) canopy.material.addEventListener("dispose", () => map.dispose());
    group.add(canopy);
    if (this.verts.length) {
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(this.verts, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(this.tints, 3));
      geo.setAttribute("normal", new T.Float32BufferAttribute(this.normals, 3));
      const mesh = new T.Mesh(
        geo,
        new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.ownMaterial = true;
      group.add(mesh);
    }
    if (!this.shadows.length) return;
    const positions: number[] = [],
      alphas: number[] = [];
    for (let k = 0; k < this.shadows.length; k += 3) {
      const [x, z, r] = this.shadows.slice(k, k + 3);
      for (let j = 0; j < 16; j++) {
        const a = (j * Math.PI) / 8,
          b = ((j + 1) * Math.PI) / 8;
        positions.push(
          x,
          -0.176,
          z,
          x + r * Math.cos(a),
          -0.176,
          z + r * Math.sin(a),
          x + r * Math.cos(b),
          -0.176,
          z + r * Math.sin(b),
        );
        alphas.push(
          0.06,
          0.08,
          0.01,
          0.52,
          0.06,
          0.08,
          0.01,
          0,
          0.06,
          0.08,
          0.01,
          0,
        );
      }
    }
    const shadow = new T.BufferGeometry();
    shadow.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    shadow.setAttribute("color", new T.Float32BufferAttribute(alphas, 4));
    const shade = new T.Mesh(
      shadow,
      new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    );
    shade.userData.ownMaterial = true;
    group.add(shade);
  }
}

function neighbor(
  b: Batch,
  x: number,
  z: number,
  index: number,
  front: number,
) {
  const color = ["#d2cdc0", "#b5b9ae", "#e7dbc1", "#a6a9a2"][index % 4];
  const W = 9.2,
    D = 7,
    h = index % 3 === 0 ? 5.7 : 3;
  const roof = ["#525659", "#725349", "#484f48"][index % 3];
  b.block(color, x, -0.18, z, W, h + 0.18, D, "wall");
  for (const s of [-1, 1]) {
    b.block(roof, x, h + 0.69, z + s * 2, W + 1, 0.19, 4.48, "plain", s * 0.43);
    const shape = new T.Shape();
    shape.moveTo(-3.5, 0);
    shape.lineTo(0, 1.61);
    shape.lineTo(3.5, 0);
    shape.closePath();
    b.put(
      new T.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false })
        .rotateY(Math.PI / 2)
        .translate(x + s * (W / 2 - 0.05) - 0.05, h, z),
      color,
    );
    b.block("#454941", x, h - 0.09, z + s * 3.56, W + 0.24, 0.19, 0.24);
    for (const dx of [-3, -0.5, 2.6]) {
      for (let y = 0.69; y < h - 1.35; y += 2.72) {
        const lit = (index + Math.round(dx + y)) % 3 === 0;
        b.block("#494e4a", x + dx, y, z + (s * D) / 2, 1.56, 1.48, 0.12);
        b.block(
          lit ? "#ae8a59" : "#697c7f",
          x + dx,
          y + 0.09,
          z + s * (D / 2 + 0.045),
          1.38,
          1.28,
          0.095,
          lit ? "outdoorLit" : "plain",
        );
        b.block(
          "#494e4a",
          x + dx,
          y,
          z + s * (D / 2 + 0.105),
          0.055,
          1.44,
          0.04,
        );
        b.block(
          color,
          x + dx,
          y - 0.05,
          z + s * (D / 2 + 0.08),
          1.69,
          0.07,
          0.23,
          "wall",
        );
      }
    }
    for (const dz of [-1.65, 1.5]) {
      const u = x + (s * W) / 2;
      for (let y = 0.74; y < h - 1.35; y += 2.72) {
        const lit = (index % 2 === 0) === dz > 0;
        b.block("#494e4a", u, y, z + dz, 0.13, 1.37, 1.6);
        b.block(
          lit ? "#ae8a59" : "#697c7f",
          u + s * 0.066,
          y + 0.08,
          z + dz,
          0.02,
          1.21,
          1.44,
          lit ? "outdoorLit" : "plain",
        );
        b.block("#494e4a", u + s * 0.08, y, z + dz, 0.04, 1.35, 0.045);
        b.block("#494e4a", u + s * 0.08, y + 0.97, z + dz, 0.04, 0.045, 1.52);
        b.block(
          color,
          u + s * 0.08,
          y - 0.06,
          z + dz,
          0.24,
          0.08,
          1.72,
          "wall",
        );
        b.block("#494e4a", u + s * 0.17, y + 1.45, z + dz, 0.4, 0.08, 1.81);
      }
    }
  }
  b.block("#725239", x + 1.07, 0, z + (front * D) / 2, 0.96, 2.2, 0.1);
  b.block(
    "#d0c6af",
    x + 1.07,
    -0.18,
    z + front * (D / 2 + 2),
    1.28,
    0.055,
    4.2,
    "stone",
  );
  b.block(color, x + 2.7, h + 0.2, z - 1, 0.8, 2, 0.72);
}

// Bake a radial falloff into the ground and paving at each path light.
// The clock only changes the intensity of this one additive mesh.
class Garden extends T.Group {
  pools?: T.MeshBasicMaterial;
  pathLights(points: [number, number][], entry?: number, front = 0) {
    if (!points.length) return;
    const positions: number[] = [],
      colors: number[] = [],
      indices: number[] = [];
    for (const [x, z] of points) {
      for (const path of [false, true]) {
        if (path && entry === undefined) continue;
        const n = 16;
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= n; j++) {
            const u = path
              ? entry! - 0.87 + (1.74 * i) / n
              : x - 1.25 + (2.5 * i) / n;
            const v = path
              ? front + 1.61 + (3.42 * j) / n
              : z - 1.25 + (2.5 * j) / n;
            const strength =
              Math.max(0, 1 - Math.hypot(x - u, z - v) / 1.25) ** 2;
            const at = positions.length / 3;
            positions.push(u, path ? -0.076 : -0.177, v);
            colors.push(strength, strength * 0.57, strength * 0.21);
            if (i < n && j < n)
              indices.push(
                at,
                at + 1,
                at + n + 1,
                at + 1,
                at + n + 2,
                at + n + 1,
              );
          }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    this.pools = new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const light = new T.Mesh(geo, this.pools);
    light.userData.ownMaterial = true;
    this.add(light);
  }
}

export function landscape(site: Site, setting: Landscape, finishes: Finishes) {
  const batch = new Batch(finishes);
  const group = new Garden(),
    plants = new Planting(batch);
  const { left, right, front, back, entry } = site;
  const mid = (left + right) / 2;
  if (setting === "Studio") {
    batch.block("#edede8", mid, -0.26, 0, 1250, 0.075, 1250);
    batch.finish("Studio", group);
    return group;
  }
  const rand = randomSequence(40),
    leafMap = leaves(),
    foliageRand = randomSequence(88);
  // Keep obstacles independent of the ground so an orbit can see behind them.
  function obstacle(x: number, z: number, r: number, h: number) {
    const node = new T.Group();
    node.userData.obstacle = { x, z, r, h };
    group.add(node);
    return node;
  }
  function tree(x: number, z: number, height: number, far = false) {
    if (!available(site, x, z, height * 0.15)) return;
    const node = obstacle(x, z, height * (far ? 0.52 : 0.29), height * 1.14);
    const b = new Batch(finishes),
      p = new Planting(b, foliageRand);
    p.tree(x, z, height, far);
    p.finish(node, leafMap);
    b.finish("Tree", node);
  }
  function home(x: number, z: number, index: number, side: number) {
    if (!available(site, x, z, 5.2, 4.4)) return;
    const node = obstacle(x, z, 6.25, index % 3 === 0 ? 7.5 : 4.85),
      b = new Batch(finishes);
    neighbor(b, x, z, index, side);
    b.finish("Neighbor", node);
  }
  lawn(site, finishes, group);
  const street = streetCentre(site);
  if (setting === "Neighborhood") {
    const streetLength = right - left + 208;
    batch.block(
      "#636567",
      mid,
      -0.19,
      street,
      streetLength,
      0.025,
      6.2,
      "concrete",
    );
    for (const s of [-1, 1]) {
      batch.block(
        "#b8b6ab",
        mid,
        -0.18,
        street + s * 3.2,
        streetLength,
        0.12,
        0.28,
      );
      batch.block(
        "#d9d6cb",
        mid,
        -0.18,
        street + s * 4.1,
        streetLength,
        0.1,
        1.56,
        "stone",
      );
      for (let i = -5; i <= 5; i++) {
        const x = mid + i * 16;
        if (s === -1 && x > left - 10 && x < right + 10) continue;
        home(x, street + s * 12, i + 6 + (s === 1 ? 1 : 0), -s);
        tree(x + 5.4, street + s * 7.9, 5 + rand() * 3.1, true);
      }
    }
    for (let i = -4; i <= 4; i++) home(mid + i * 15, back - 14, i + 6, 1);
    for (const x of [left - 3.25, right + 3.25]) {
      const length = front - back + 5;
      if (!available(site, x, (front + back) / 2 - 1, 0.12, length / 2))
        continue;
      for (let j = 0; j < 6; j++)
        batch.block(
          "#9e8566",
          x,
          0.21 * j - 0.14,
          (front + back) / 2 - 1,
          0.07,
          0.19,
          length,
          "grain",
        );
      for (let j = 0; j <= length; j += 2.4)
        batch.block("#544f42", x, -0.18, front + 1.5 - j, 0.11, 1.32, 0.12);
    }
    for (let i = 0; i < 9; i++) {
      const x = mid + (i - 4) * 5;
      tree(x, back - 6 - rand() * 2, 4.4 + rand() * 4.5, true);
    }
  } else {
    // Merge distant crowns by sector. An orbit can temporarily hide the
    // closest sector without discarding the forest behind the building.
    const horizonRand = randomSequence(494);
    const sectors = 12,
      step = (2 * Math.PI) / sectors;
    const radius = Math.hypot(right - left, front - back) * 0.5 + 24;
    const mz = (back + front) * 0.5;
    for (let i = 0; i < sectors; i++) {
      const angle = i * step;
      const belt = new Planting(batch, horizonRand);
      const centerX = mid + Math.sin(angle) * radius,
        centerZ = mz + Math.cos(angle) * radius;
      let count = 0;
      for (let j = 0; j < 7; j++) {
        const a = angle + step * ((j + 0.5) / 7 - 0.5),
          d = radius + 5 * horizonRand();
        const x = mid + Math.sin(a) * d,
          z = mz + Math.cos(a) * d;
        if (!available(site, x, z, 5)) continue;
        belt.distant(x, z, 2.6 + 2.2 * horizonRand());
        count++;
      }
      if (count)
        belt.finish(
          obstacle(centerX, centerZ, radius * step * 0.5 + 4, 9),
          leafMap,
        );
    }
    // Stagger the woodland on all four sides, including the view from
    // the front windows. Keep a clearing between the house and the trees.
    for (let j = 0; j < 40; j++) {
      const a = j * 2.4,
        dx = Math.sin(a),
        dz = Math.cos(a);
      const offset = 8 + rand() * 18;
      const x = mid + dx * (offset + (right - left) * 0.72);
      const z = (front + back) / 2 + dz * (offset + (front - back) * 0.72);
      tree(x, z, 4.8 + rand() * 8, true);
    }
    for (const { x, z, dx, dz } of perimeter(site, 1, 60)) {
      const dist = 7 + rand() * 5;
      const u = x + dx * dist,
        v = z + dz * dist;
      if (available(site, u, v, 2.4))
        plants.thicket(u, v, 0.65 + rand() * 0.84);
    }
  }
  for (const s of [-1, 1]) {
    const edge = s === -1 ? left : right;
    tree(edge + s * 2.1, back + 0.5, 7.6);
    tree(
      edge + s * 2.25,
      front + (s === -1 ? 2.1 : -1.25),
      s === -1 ? 6.6 : 5.2,
    );
  }
  for (const { x, z, dx, dz } of perimeter(site, 0.54, 108)) {
    if (dz === 1 && entry !== null && Math.abs(x - entry) < 1.94) continue;
    const t = dx ? z : x;
    const drift = 0.5 + 0.5 * Math.sin(t * 1.47 + dx * 3);
    const depth = 1.25 + 0.46 * drift;
    if (
      !available(
        site,
        x + dx * 1.25,
        z + dz * 1.25,
        dx ? 1.05 : 0.49,
        dx ? 0.49 : 1.05,
      )
    )
      continue;
    const shrub = 0.36 + rand() * 0.15 + 0.15 * (1 - drift);
    plants.hedge(x + dx * 0.75, z + dz * 0.75, shrub);
    if (rand() < 0.33)
      plants.rock(x + dx * depth, z + dz * depth, 0.17 + rand() * 0.22);
    if (drift > 0.25)
      plants.flowers(
        x + dx * (depth - 0.1),
        z + dz * (depth - 0.1),
        0.29 + rand() * 0.15,
        drift > 0.58,
      );
    for (let j = 0; j < 4; j++) {
      const spread = rand() * 0.54 - 0.27,
        reach = depth - 0.4 + rand() * 0.67;
      plants.tuft(
        x + dx * reach + dz * spread,
        z + dz * reach + dx * spread,
        0.16 + rand() * 0.26,
      );
    }
    if (dx || dz === -1) {
      const far = 2.1 + rand() * 0.47;
      if (available(site, x + dx * far, z + dz * far, 0.96))
        plants.hedge(x + dx * far, z + dz * far, 0.48 + 0.41 * drift);
    }
  }
  if (entry !== null && available(site, entry, front + 3.32, 0.9, 1.73, true)) {
    const lights: [number, number][] = [];
    batch.block(
      "#58574c",
      entry,
      -0.18,
      front + 3.32,
      1.79,
      0.046,
      3.46,
      "stone",
    );
    for (let i = 0; i < 7; i++)
      batch.block(
        "#e5dfce",
        entry,
        -0.18,
        front + 1.84 + i * 0.495,
        1.74,
        0.1,
        0.457,
        "stone",
      );
    for (const s of [-1, 1]) {
      for (let j = 0; j < 16; j++) {
        const x = entry + s * (1.08 + rand() * 0.22),
          z = front + 1.67 + j * 0.204;
        if (!available(site, x, z, 0.22)) continue;
        plants.tuft(x, z, 0.26);
        if (j % 3 === 0) plants.flowers(entry + s * 1.46, z, 0.26, j % 2 === 0);
        if (j % 4 === 1) plants.rock(entry + s * 1.62, z, 0.19);
      }
      for (let i = 0; i < 2; i++) {
        const x = entry + s * 1.21,
          z = front + 1.7 + i * 2.54;
        if (!available(site, x, z, 0.12)) continue;
        lights.push([x, z]);
        batch.block("#303931", x, -0.17, z, 0.095, 0.53, 0.095);
        batch.block("#ffe7ae", x, 0.36, z, 0.095, 0.12, 0.095, "outdoorLit");
        batch.block("#303931", x, 0.48, z, 0.11, 0.027, 0.11);
      }
    }
    group.pathLights(lights, entry, front);
  }
  plants.finish(group, leafMap, true);
  batch.finish("Garden", group);
  return group;
}

// Test the camera-to-house sight lines against upright bounding cylinders.
// This leaves distant houses and trees in view while hiding foreground obstacles.
export function clearSightLines(
  group: T.Group,
  site: Site,
  eye: T.Vector3,
  walk: boolean,
) {
  const { left, right, back, front } = site;
  for (const obj of group.children) {
    const post = obj.userData.obstacle;
    if (!post) continue;
    obj.visible = true;
    if (walk) continue;
    const ax = post.x - eye.x,
      az = post.z - eye.z;
    for (let i = 0; i <= 6 && obj.visible; i++) {
      for (let j = 0; j <= 6; j++) {
        if (i !== 0 && i !== 6 && j !== 0 && j !== 6) continue;
        const dx = left + ((right - left) * i) / 6 - eye.x,
          dz = back + ((front - back) * j) / 6 - eye.z;
        const len2 = dx * dx + dz * dz;
        if (len2 < 1e-6) continue;
        const t = Math.max(0, Math.min(1, (ax * dx + az * dz) / len2));
        if (
          (ax - dx * t) ** 2 + (az - dz * t) ** 2 < post.r ** 2 &&
          eye.y * (1 - t) < post.h
        ) {
          obj.visible = false;
          break;
        }
      }
    }
  }
}
