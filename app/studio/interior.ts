import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { type Batch } from "./build";
import { type Rect } from "./plan";
import type { Kind } from "./objects";
import { projectUV, randomSequence, type Surface } from "./materials";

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
    if (surface !== "plain") projectUV(g, 1.6);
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
