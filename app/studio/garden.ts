import * as T from "three";
import { type Site, Batch } from "./build";
import { randomSequence, Finishes } from "./materials";

export type Landscape = "Neighborhood" | "Woodland" | "Studio";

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
    const g = new T.CylinderGeometry(r * 0.43, r, v.length(), 10, 7);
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
    this.builder.put(g, "#635144", "grain");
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
      "#657e3d",
      "#82984a",
      "#44683b",
      "#76904a",
      "#81954e",
      "#597438",
    ];
    const offset = Math.floor(rand() * palette.length);
    const trunk = h * 0.48;
    this.stem(x, -0.19, z, 0.08, trunk + 0.2, 0.08, h * 0.034);
    this.shadow(x, z, h * 0.57);
    const n = far ? 5 : 13;
    for (let k = 0; k < n; k++) {
      const a = k * 2.4 + rand() * 0.43;
      const reach = h * (0.26 - (0.19 * k) / n) * (0.64 + rand() * 0.4);
      const dx = Math.cos(a) * reach,
        dz = Math.sin(a) * reach;
      const y = h * (0.24 + (0.185 * k) / n),
        dy = h * (0.22 + (0.18 * k) / n + rand() * 0.1);
      this.stem(x, y, z, dx, dy, dz, h * 0.016);
      this.spray(
        x + dx,
        y + dy,
        z + dz,
        h * (0.15 + rand() * 0.08),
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
      this.rand() > 0.5 ? "#66833e" : "#4b6b38",
    );
    this.shadow(x, z, r * 1.5);
  }
  tuft(x: number, z: number, r: number) {
    const rand = this.rand;
    const base = new T.Color(rand() < 0.4 ? "#99a55e" : "#6b8a49");
    for (let j = 0; j < 45; j++) {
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
    for (const dx of [-3, -0.5, 2.6]) {
      for (let y = 0.69; y < h - 1.35; y += 2.72) {
        b.block("#494e4a", x + dx, y, z + (s * D) / 2, 1.56, 1.48, 0.12);
        b.block(
          "#809699",
          x + dx,
          y + 0.09,
          z + s * (D / 2 + 0.045),
          1.38,
          1.28,
          0.095,
        );
        b.block("#e9e1d3", x + dx, y, z + s * (D / 2 + 0.12), 0.07, 1.44, 0.04);
      }
    }
    for (const dz of [-1.65, 1.5])
      b.block("#556363", x + (s * W) / 2, 0.74, z + dz, 0.08, 1.34, 1.55);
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

export function landscape(site: Site, setting: Landscape, finishes: Finishes) {
  const batch = new Batch(finishes);
  const group = new T.Group(),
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
    const node = obstacle(x, z, height * 0.29, height * 1.14);
    const b = new Batch(finishes),
      p = new Planting(b, foliageRand);
    p.tree(x, z, height, far);
    p.finish(node, leafMap);
    b.finish("Tree", node);
  }
  function home(x: number, z: number, index: number, side: number) {
    const node = obstacle(x, z, 6.25, index % 3 === 0 ? 7.5 : 4.85),
      b = new Batch(finishes);
    neighbor(b, x, z, index, side);
    b.finish("Neighbor", node);
  }
  batch.block("#738e56", mid, -0.24, 0, 1400, 0.06, 1400, "grass");
  const street = front + 10;
  if (setting === "Neighborhood") {
    batch.block("#737575", mid, -0.19, street, 260, 0.025, 6.2, "wall");
    for (const s of [-1, 1]) {
      batch.block("#d5d2c4", mid, -0.18, street + s * 3.2, 250, 0.12, 0.28);
      batch.block(
        "#d9d6cb",
        mid,
        -0.18,
        street + s * 4.1,
        250,
        0.1,
        1.56,
        "stone",
      );
      for (let i = -5; i <= 5; i++) {
        const x = i * 16;
        if (s === -1 && x > left - 10 && x < right + 10) continue;
        home(x, street + s * 12, i + 6 + (s === 1 ? 1 : 0), -s);
        tree(x + 5.4, street + s * 7.9, 5 + rand() * 3.1, true);
      }
    }
    for (let i = -4; i <= 4; i++) home(i * 15, back - 14, i + 6, 1);
    for (const x of [left - 3.25, right + 3.25]) {
      const length = front - back + 5;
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
    for (let j = 0; j < 52; j++) {
      const a = j * 2.4;
      const r = Math.max(right - left, front - back) * 0.73 + 6 + rand() * 16;
      if (Math.cos(a) > 0.75) continue;
      tree(
        mid + Math.sin(a) * r,
        (front + back) * 0.5 + Math.cos(a) * r,
        6 + rand() * 8,
        true,
      );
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
    for (let i = 0; i < 17; i++) {
      const z = back + rand() * (front - back);
      plants.hedge(edge + s * (1.3 + rand() * 1.7), z, 0.38 + rand() * 0.45);
    }
  }
  for (let x = left - 0.5; x < right + 0.5; x += 0.48) {
    if (entry !== null && Math.abs(x - entry) < 1.85) continue;
    plants.hedge(x, front + 0.55, 0.29 + rand() * 0.35);
    for (let j = 0; j < 5; j++)
      plants.tuft(
        x + rand() * 0.4,
        front + 1 + rand() * 0.62,
        0.22 + rand() * 0.38,
      );
  }
  if (entry !== null) {
    for (let i = 0; i < 7; i++)
      batch.block(
        "#e5dfce",
        entry,
        -0.18,
        front + 1.84 + i * 0.495,
        1.74,
        0.1,
        0.45,
        "stone",
      );
    for (const s of [-1, 1]) {
      for (let j = 0; j < 18; j++)
        plants.tuft(
          entry + s * (1.05 + rand() * 0.3),
          front + 1.55 + rand() * 3.32,
          0.28,
        );
      for (let i = 0; i < 2; i++) {
        const x = entry + s * 1.21,
          z = front + 1.7 + i * 2.54;
        batch.block("#303931", x, -0.17, z, 0.095, 0.53, 0.095);
        batch.block("#ffe7ae", x, 0.36, z, 0.095, 0.12, 0.095, "outdoorLit");
        batch.block("#303931", x, 0.48, z, 0.11, 0.027, 0.11);
      }
    }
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
