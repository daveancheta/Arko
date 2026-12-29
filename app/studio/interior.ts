import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { type Batch } from "./build";
import { type Rect } from "./plan";
import type { Kind } from "./objects";
import { projectUV, randomSequence, type Surface } from "./materials";

// The second UV set preserves the plaster grain while shading wall junctions.
export function wallShadows(house: T.Group, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, "#aaa");
  gradient.addColorStop(0.08, "#efefef");
  gradient.addColorStop(0.28, "white");
  gradient.addColorStop(0.75, "white");
  gradient.addColorStop(0.95, "#ddd");
  gradient.addColorStop(1, "#777");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 2, 256);
  for (const mesh of house.children) {
    if (!(mesh instanceof T.Mesh)) continue;
    if (mesh.name !== "Walls" && mesh.material.name !== "wall") continue;
    const { position, normal } = mesh.geometry.attributes;
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++)
      uv[i * 2 + 1] =
        Math.abs(normal.getY(i)) > 0.5 ? 0.5 : position.getY(i) / height;
    mesh.geometry.setAttribute("uv1", new T.BufferAttribute(uv, 2));
    const ao = new T.CanvasTexture(canvas);
    ao.channel = 1;
    mesh.material = mesh.material.clone();
    mesh.material.aoMap = ao;
    mesh.material.addEventListener("dispose", () => ao.dispose());
    mesh.userData.ownMaterial = true;
  }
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
  const scale = 960 / Math.max(width, depth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(depth * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  function shade(rects: Rect[], blur: number, color: string, inset: number) {
    ctx.beginPath();
    for (const [x, y, w, h] of rects) {
      const dx = Math.min(inset, w * 0.15),
        dy = Math.min(inset, h * 0.15);
      ctx.rect(
        (x + dx) * unit * scale,
        (y + dy) * unit * scale,
        (w - 2 * dx) * unit * scale,
        (h - 2 * dy) * unit * scale,
      );
    }
    ctx.filter = "blur(" + Math.max(0.5, blur * scale) + "px)";
    ctx.fillStyle = color;
    ctx.fill();
  }
  shade(walls, 0.23, "#000000d0", 0);
  shade(walls, 0.055, "#000000c0", 0);
  shade(objects, 0.11, "#00000086", 0.04 / unit);
  const ao = new T.CanvasTexture(canvas);
  ao.channel = 1;
  let attached = false;
  for (const mesh of house.children) {
    if (!(mesh instanceof T.Mesh) || !["Slab", "Rug"].includes(mesh.name))
      continue;
    const geometry = mesh.geometry;
    const p = geometry.getAttribute("position");
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[2 * i] = p.getX(i) / width + 0.5;
      uv[2 * i + 1] = 0.5 - p.getZ(i) / depth;
    }
    geometry.setAttribute("uv1", new T.BufferAttribute(uv, 2));
    mesh.material = mesh.material.clone();
    mesh.material.aoMap = ao;
    mesh.userData.ownMaterial = true;
    if (!attached) {
      mesh.material.addEventListener("dispose", () => ao.dispose());
      attached = true;
    }
  }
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
    ivory = "#f5ecda";
  const add = (
    g: T.BufferGeometry,
    color: string,
    surface: Surface = "plain",
  ) => {
    g.rotateY((-turn * Math.PI) / 2).translate(x, 0, z);
    if (surface === "plain" && (color === brass || color === ink))
      surface = "metal";
    if (surface !== "plain") projectUV(g, surface === "cloth" ? 0.48 : 1.6);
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
  ) {
    const geo = r
      ? new RoundedBoxGeometry(w, h, d, 2, r)
      : new T.BoxGeometry(w, h, d);
    add(geo.translate(u, y + h / 2, v), color);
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
      );
      block(ink, u, h - 0.12, b * 0.505 + 0.022, 0.11, 0.018, 0.022);
    }
    if (kind === "Island") {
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
        );
      for (const s of [-1, 1])
        block(
          ivory,
          s * (a / 2 - 0.012),
          0,
          -0.021,
          0.034,
          0.916,
          b + 0.085,
          0.005,
        );
      block(ivory, 0, 0.875, -b / 2 - 0.032, a, 0.045, 0.065, 0.004);
      for (const s of [-1, 1]) pendant(s * a * 0.26, 0);
      cylinder("#bb8560", 0, 0.92, b * 0.11, 0.19, 0.086, 0.1);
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
    block(ink, 0, 0.925, 0, a * 0.96, 0.012, b * 0.95, 0.005);
    block(ink, 0, 0.15, b / 2, a * 0.89, 0.53, 0.032, 0.012);
    block("#66706e", 0, 0.23, b / 2 + 0.018, a * 0.68, 0.3, 0.01);
    block(brass, 0, 0.61, b / 2 + 0.04, a * 0.76, 0.023, 0.04);
    for (const u of [-0.32, -0.11, 0.11, 0.32])
      add(
        new T.CylinderGeometry(0.029, 0.029, 0.038, 16)
          .rotateX(Math.PI / 2)
          .translate(u * a, 0.79, b / 2 + 0.015),
        ink,
      );
    if (height > 1.94) {
      block(ink, 0, 1.78, -0.08 * b, a, 0.09, b * 0.84, 0.012);
      block(ink, 0, 1.87, -0.33 * b, a * 0.52, height - 1.87, b * 0.34);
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
  } else if (kind === "Dining table") {
    pendant(0, 0);
    cylinder("#ae8463", 0, 0.8, 0, 0.066, 0.206, 0.094);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        cylinder(ivory, s * a * 0.29, 0.8, t * b * 0.3, 0.125, 0.014);
        cylinder("#e0d6c9", s * a * 0.29, 0.814, t * b * 0.3, 0.096, 0.014);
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
    cylinder("#875d40", a * 0.23, 0.42, 0, 0.084, 0.123, 0.122);
  } else if (kind === "Nightstand") {
    cylinder(ink, 0, 0.52, 0, 0.097, 0.035);
    cylinder(brass, 0, 0.55, 0, 0.022, 0.24);
    cylinder(ivory, 0, 0.72, 0, 0.105, 0.21, 0.14, "lit");
  } else if (kind === "Vanity" && height >= 2.1) {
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
    for (const s of [-1, 1]) {
      block("#89745d", 0, 0.015, b * s * 0.45, 0.92 * a, 0.0015, 0.012);
      block("#89745d", s * 0.46 * a, 0.015, 0, 0.012, 0.0015, 0.9 * b);
    }
  }
}
