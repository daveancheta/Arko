import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Batch } from "./build";
import type { Surface } from "./materials";
import { sizes } from "./objects.ts";

type Section = [z: number, halfWidth: number, height: number];

// Join transverse sections from the nose (-Z) to the tail. Each ring runs
// counterclockwise viewed from behind, with separate flat end caps.
function shell(rings: T.Vector3[][]) {
  const vertices = rings.flat();
  const n = rings[0].length,
    last = vertices.length - n;
  const faces: number[] = [];
  for (let i = 0; i < last; i++) {
    const j = i % n === n - 1 ? i - n + 1 : i + 1;
    faces.push(i, j, i + n, j, j + n, i + n);
  }
  const g = new T.BufferGeometry().setFromPoints(vertices);
  g.setIndex(faces);
  g.computeVertexNormals();
  const sides = g.toNonIndexed();
  const caps: T.Vector3[] = [];
  for (let i = 1; i < n - 1; i++) {
    caps.push(
      vertices[0],
      vertices[i + 1],
      vertices[i],
      vertices[last],
      vertices[last + i],
      vertices[last + i + 1],
    );
  }
  const cap = new T.BufferGeometry().setFromPoints(caps);
  cap.computeVertexNormals();
  for (const geo of [sides, cap])
    geo.setAttribute(
      "uv",
      new T.BufferAttribute(
        new Float32Array(geo.attributes.position.count * 2),
        2,
      ),
    );
  return [sides, cap];
}

export function vehicle(
  batch: Pick<Batch, "put">,
  kind: "Car" | "SUV",
  x: number,
  z: number,
  turn: number,
  width: number,
  length: number,
) {
  const suv = kind === "SUV",
    [w, d] = sizes[kind];
  const paint = suv ? "#e7e5dc" : "#ad2831",
    glass = "#243540",
    black = "#171c21",
    alloy = "#bac2c6";
  const add = (
    g: T.BufferGeometry,
    color: string,
    surface: Surface = "plain",
  ) => {
    g.scale(width / w, width / w, length / d)
      .rotateY((-turn * Math.PI) / 2)
      .translate(x, 0, z);
    batch.put(g, color, color === paint ? "automotive" : surface);
  };
  const block = (
    color: string,
    u: number,
    y: number,
    v: number,
    a: number,
    h: number,
    b: number,
    r = 0.01,
  ) => {
    add(
      new RoundedBoxGeometry(a, h, b, 1, r).translate(u, y, v),
      color,
      color === alloy ? "automotive" : "plain",
    );
  };
  const rod = (color: string, points: T.Vector3[], r: number) => {
    add(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points),
        Math.max(6, points.length * 2),
        r,
        8,
        false,
      ),
      color,
    );
  };
  const radius = suv ? 0.395 : 0.333,
    axles = suv ? [-1.46, 1.39] : [-1.33, 1.14];
  const base = suv ? 0.35 : 0.21;
  const profile: Section[] = suv
    ? [
        [-2.37, 0.79, 1.16],
        [-2.28, 0.91, 1.22],
        [-2, 0.935, 1.25],
        [-1.15, 0.94, 1.28],
        [-0.72, 0.93, 1.22],
        [1.9, 0.935, 1.25],
        [2.29, 0.91, 1.24],
        [2.37, 0.82, 1.18],
      ]
    : [
        [-2.19, 0.56, 0.505],
        [-2.12, 0.74, 0.61],
        [-1.92, 0.835, 0.715],
        [-1.37, 0.862, 0.836],
        [-0.96, 0.837, 0.82],
        [-0.65, 0.815, 0.804],
        [0.27, 0.809, 0.832],
        [1.15, 0.89, 0.917],
        [1.68, 0.866, 0.9],
        [2.09, 0.802, 0.84],
        [2.2, 0.69, 0.777],
      ];
  const path = new T.CatmullRomCurve3(profile.map((p) => new T.Vector3(...p)));
  const slices = path.getPoints(128);
  const arch = (v: number) => {
    const delta = Math.min(...axles.map((c) => Math.abs(c - v)));
    return delta > radius + 0.045
      ? base
      : radius + Math.sqrt((radius + 0.045) ** 2 - delta ** 2);
  };
  const body = slices.map(({ x: v, y: a, z: h }) => {
    const low = arch(v),
      bulge = suv ? 0 : 0.07 * Math.exp(-((v + 1.36) ** 2) / 0.37);
    const side = [
      [0.98, low],
      [1, low + (h - low) * 0.4],
      [0.996, h - 0.053],
      [0.953, h + bulge - 0.016],
      [0.82, h + bulge],
      [0.62, h - 0.008],
    ];
    return [
      ...side,
      ...side
        .slice()
        .reverse()
        .map(([k, y]) => [-k, y]),
    ].map(([k, y]) => new T.Vector3(k * a, y, v));
  });
  for (const g of shell(body)) add(g, paint);
  block(black, 0, base + 0.07, 0, w * 0.73, 0.2, d * 0.92, 0.07);

  // Raked glasshouse with a continuous roof edge and painted pillars.
  const windows: Section[] = suv
    ? [
        [-1.02, 0.803, 1.26],
        [-0.48, 0.762, 1.746],
        [-0.31, 0.754, 1.812],
        [0.5, 0.754, 1.824],
        [1.8, 0.759, 1.814],
        [2.09, 0.766, 1.789],
        [2.32, 0.825, 1.222],
      ]
    : [
        [-1.05, 0.705, 0.817],
        [-0.49, 0.625, 1.189],
        [-0.21, 0.606, 1.264],
        [0.29, 0.596, 1.28],
        [0.64, 0.6, 1.234],
        [1.16, 0.647, 1.059],
        [1.73, 0.737, 0.892],
      ];
  const belt = suv ? 1.175 : 0.779;
  const cabin = windows.map(([v, a, h]) => {
    const lower = suv ? 0.878 : 0.769;
    return [
      [lower, belt],
      [a + 0.012, h - 0.03],
      [a, h],
      [0, h + 0.028],
      [-a, h],
      [-a - 0.012, h - 0.03],
      [-lower, belt],
    ].map(([u, y]) => new T.Vector3(u, y, v));
  });
  for (const g of shell(cabin)) add(g, glass, "ceramic");
  const roof = windows.slice(2, suv ? 6 : 5).map(([v, a, h]) =>
    [
      [a, h - 0.027],
      [a, h + 0.014],
      [0.85 * a, h + 0.04],
      [0, h + 0.055],
      [-0.85 * a, h + 0.04],
      [-a, h + 0.014],
      [-a, h - 0.027],
    ].map(([u, y]) => new T.Vector3(u, y, v)),
  );
  for (const g of shell(roof)) add(g, paint);

  for (const sign of [-1, 1]) {
    const point = (u: number, y: number, v: number) =>
      new T.Vector3(sign * u, y, v);
    rod(
      paint,
      windows.map(([v, a, h]) => point(a, h, v)),
      suv ? 0.039 : 0.032,
    );
    for (const i of suv ? [3, 4, 5] : [3, 4]) {
      const [v, a, h] = windows[i];
      rod(
        i === windows.length - 2 || (!suv && i === 4) ? paint : black,
        [
          point(a, h, v),
          point(suv ? 0.882 : 0.77, belt, v + (i === 3 ? 0 : 0.15)),
        ],
        i === 3 ? 0.034 : 0.058,
      );
    }
    if (suv) {
      block(black, sign * 0.69, 1.902, 0.87, 0.052, 0.058, 2.45, 0.025);
      for (const v of [-0.26, 1.96])
        block(black, sign * 0.69, 1.864, v, 0.072, 0.074, 0.17);
      block(black, sign * 0.885, 0.309, 0.01, 0.16, 0.072, 1.94);
    }
    // Pressed door joints follow the taper between the axles.
    const joint = suv ? "#767779" : "#641d25";
    for (const v of suv ? [-0.91, 0.48] : [-0.86, 0.59]) {
      const sample = slices.reduce((a, b) =>
        Math.abs(a.x - v) < Math.abs(b.x - v) ? a : b,
      );
      const a = sample.y;
      rod(
        joint,
        [
          point(a * 0.985, base + 0.067, v),
          point(a, base + (sample.z - base) * 0.4, v),
          point(a * 0.996, sample.z - 0.053, v),
          point(a * 0.95, sample.z - 0.013, v),
        ],
        0.005,
      );
    }
    if (suv) {
      block(black, sign * 0.694, 0.693, -2.368, 0.178, 0.36, 0.065, 0.029);
      block(alloy, sign * 0.694, 0.535, -2.401, 0.139, 0.034, 0.02);
      block(alloy, sign * 0.54, 0.794, -2.388, 0.044, 0.658, 0.045, 0.019);
      rod(
        black,
        [point(0.756, 1.802, 1.375), point(0.885, 1.213, 1.455)],
        0.03,
      );
    }
    const my = suv ? 1.31 : 0.908,
      mz = suv ? -0.822 : -0.63;
    block(black, sign * w * 0.427, my - 0.053, mz, 0.173, 0.081, 0.07);
    block(paint, sign * w * 0.461, my, mz, 0.076 * w, 0.106, 0.194, 0.049);
    for (const v of suv ? [0.33, 1.23] : [0.46])
      block(
        alloy,
        sign * (suv ? 0.934 : 0.83),
        suv ? 1.082 : 0.709,
        v,
        0.025,
        0.027,
        0.158,
      );

    for (const axle of axles) {
      const disc = (u: number, r: number, t: number, color: string) => {
        add(
          new T.CylinderGeometry(r, r, t, 40)
            .rotateZ(Math.PI / 2)
            .translate(sign * u, radius, axle),
          color,
        );
      };
      const outer = w / 2 - 0.03;
      // Follow the actual wheel opening, including the changing fender width.
      const lip = slices
        .filter((p) => Math.abs(p.x - axle) < radius + 0.045)
        .map(({ x: v, y: a }) => point(a * 0.989, arch(v) + 0.016, v));
      rod(suv ? "#41464a" : paint, lip, suv ? 0.031 : 0.019);
      disc(outer - 0.123, radius, 0.244, "#222529");
      disc(outer, radius * 0.721, 0.012, black);
      disc(outer + 0.007, radius * 0.568, 0.008, "#707579");
      add(
        new T.TorusGeometry(radius * 0.69, 0.013, 8, 40)
          .rotateY(Math.PI / 2)
          .translate(sign * (outer + 0.006), radius, axle),
        alloy,
        "automotive",
      );
      for (let i = 0; i < (suv ? 6 : 10); i++) {
        const angle = (i * 2 * Math.PI) / (suv ? 6 : 10);
        add(
          new T.BoxGeometry(0.021, radius * 0.66, suv ? 0.064 : 0.029)
            .translate(0, radius * 0.35, 0)
            .rotateX(angle)
            .translate(sign * (outer + 0.013), radius, axle),
          alloy,
          "automotive",
        );
      }
      disc(outer + 0.018, 0.059, 0.013, black);
      disc(outer + 0.023, 0.033, 0.009, alloy);
    }
    if (suv) {
      block(black, sign * 0.686, 1.05, -2.362, 0.405, 0.171, 0.085, 0.034);
      for (const y of [1.012, 1.101])
        block("#ebf6ff", sign * 0.686, y, -2.408, 0.37, 0.032, 0.019);
      block("#9c1723", sign * 0.66, 1.047, 2.363, 0.415, 0.178, 0.087, 0.03);
      block("#ff6151", sign * 0.66, 1.084, 2.409, 0.37, 0.031, 0.018);
    } else {
      const lamp = point(0.628, 0.678, -1.959);
      add(
        new T.SphereGeometry(1, 24, 16)
          .scale(0.151, 0.167, 0.083)
          .rotateX(0.83)
          .translate(...lamp.toArray()),
        glass,
        "ceramic",
      );
      add(
        new T.TorusGeometry(0.122, 0.014, 8, 32)
          .rotateX(0.83)
          .translate(lamp.x, 0.719, -2.006),
        "#fff4dc",
        "ceramic",
      );
      for (const dx of [-0.042, 0.042])
        for (const dy of [-0.04, 0.04])
          block(
            "#e5f4ff",
            lamp.x + dx,
            0.742 + dy * 0.68,
            -2.02 + dy * 0.74,
            0.043,
            0.028,
            0.036,
          );
      block(black, sign * 0.553, 0.367, -2.14, 0.332, 0.137, 0.12, 0.057);
      add(
        new T.CylinderGeometry(0.056, 0.056, 0.134, 24)
          .rotateX(Math.PI / 2)
          .translate(sign * 0.509, 0.251, 2.175),
        black,
      );
    }
  }
  if (suv) {
    block(black, 0, 0.817, -2.373, 1.061, 0.656, 0.076, 0.036);
    for (let i = 0; i < 5; i++)
      block(alloy, 0, 0.56 + i * 0.133, -2.417, 1.018, 0.052, 0.015, 0.007);
    block(black, 0, 0.381, -2.304, 1.685, 0.146, 0.19, 0.05);
    block(alloy, 0, 0.361, -2.396, 1.047, 0.083, 0.049);
    block(black, 0, 0.35, 2.315, 1.72, 0.16, 0.211, 0.04);
    block(paint, 0, 1.795, 2.118, 1.563, 0.081, 0.324, 0.035);
  } else {
    block(black, 0, 0.32, -2.181, 0.695, 0.125, 0.117, 0.046);
    block(black, 0, 0.673, 2.187, 1.435, 0.111, 0.081, 0.038);
    block("#ed2536", 0, 0.69, 2.229, 1.417, 0.036, 0.018);
    block(black, 0, 0.26, 2.143, 1.346, 0.162, 0.11, 0.042);
    for (let i = 0; i < 6; i++)
      block(
        black,
        0,
        0.899 - i * 0.006,
        1.761 + i * 0.045,
        0.917,
        0.019,
        0.023,
      );
  }
  block(
    "#e0e1da",
    0,
    suv ? 0.805 : 0.47,
    suv ? 2.385 : 2.21,
    0.428,
    0.114,
    0.025,
  );
}
