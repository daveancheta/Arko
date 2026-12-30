import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Batch } from "./build";
import { type Finishes, surfaceUV, type Surface } from "./materials";
import { type Item, openingHeights } from "./objects";

const graphite = "#373c3a";

// Work in the opening's local frame. Width and depth come from the actual
// wall cut, which may differ from the nominal catalogue size.
export function buildOpening(
  batch: Batch,
  palette: Finishes,
  doors: T.Group,
  o: Item,
  x: number,
  z: number,
  a: number,
  b: number,
  height: number,
) {
  const { sill, head } = openingHeights(o, height);
  if (a <= 0 || b <= 0 || head <= sill) return;
  const rotation = (-o.turn * Math.PI) / 2;
  function block(
    u: number,
    y: number,
    v: number,
    width: number,
    h: number,
    depth: number,
    color = graphite,
    surface: Surface = "metal",
  ) {
    const part = new T.BoxGeometry(width, h, depth)
      .translate(u, y + h / 2, v)
      .rotateY(rotation)
      .translate(x, 0, z);
    batch.put(surfaceUV(part, surface, h > width), color, surface);
  }

  // Rails meet the stiles at their inside faces. Keeping the surround inside
  // the cut also allows adjacent windows to share a wall without trim clashes.
  function surround(
    width: number,
    bottom: number,
    top: number,
    section: number,
    depth: number,
    v = 0,
  ) {
    for (const side of [-1, 1])
      block(
        (side * (width - section)) / 2,
        bottom,
        v,
        section,
        top - bottom,
        depth,
      );
    const between = width - 2 * section;
    block(0, top - section, v, between, section, depth);
    if (o.kind !== "Door") block(0, bottom, v, between, section, depth);
  }

  if (o.kind !== "Door") {
    const ledge = sill > 0 ? Math.min(0.026, (head - sill) / 10) : 0;
    if (ledge) block(0, sill, 0, a, ledge, b + 0.055, "#eae3d6", "ceramic");
    const bottom = sill + ledge;
    const rail = Math.min(0.046, a / 8, (head - bottom) / 8);
    const depth = Math.min(0.085, b * 0.8);
    surround(a, bottom, head, rail, depth);
    const inner = a - 2 * rail;
    const panels = Math.min(16, Math.ceil(inner / 1.25));
    const mullion = rail * 0.85;
    const pane = (inner - (panels - 1) * mullion) / panels;
    const bead = rail * 0.2;
    const light = head - bottom - 2 * rail;
    for (let i = 0; i < panels; i++) {
      const left = -inner / 2 + i * (pane + mullion);
      if (i) block(left - mullion / 2, bottom + rail, 0, mullion, light, depth);
      const center = left + pane / 2;
      for (const side of [-1, 1]) {
        block(
          center + (side * (pane - bead)) / 2,
          bottom + rail,
          0,
          bead,
          light,
          depth * 0.52,
        );
        const y = side < 0 ? bottom + rail : head - rail - bead;
        block(center, y, 0, pane - 2 * bead, bead, depth * 0.52);
      }
      block(
        center,
        bottom + rail + bead,
        0,
        pane - 2 * bead,
        light - 2 * bead,
        Math.min(0.012, depth / 4),
        "#9cc2c8",
        "glass",
      );
    }
    return;
  }

  const jamb = Math.min(0.033, a / 10, (head - sill) / 10);
  surround(a, sill, head, jamb, b);
  const clear = a - 2 * jamb;
  const gap = Math.min(0.003, jamb / 6);
  const thickness = Math.min(0.042, b * 0.55);
  const hinge = o.hinge === 1 ? 1 : -1;
  // Survey swing angles use the raster axes, which swap on vertical walls.
  const swing = o.swing ? o.swing * (o.turn % 2 ? -1 : 1) : -hinge * 90;
  const side = hinge * Math.sign(swing);
  const stopDepth = b - thickness;
  surround(
    clear,
    sill,
    head - jamb,
    jamb * 0.42,
    stopDepth,
    (-side * thickness) / 2,
  );

  const width = clear - 2 * gap;
  const undercut = Math.min(0.008, jamb / 3);
  const h = head - jamb - gap - sill - undercut;
  const pin = Math.min(0.005, thickness / 6);
  const pivot = new T.Group();
  pivot.name = "Door_hinge";
  pivot.position
    .set((hinge * (clear - gap)) / 2, sill + undercut, side * (b / 2 + pin))
    .applyAxisAngle(new T.Vector3(0, 1, 0), rotation)
    .add(new T.Vector3(x, 0, z));
  pivot.rotation.y = rotation;
  pivot.userData.swingDegrees = swing;
  doors.add(pivot);

  // The leaf and its fittings share one pivot so a swing never moves the jamb.
  const u = (-hinge * (width + gap)) / 2;
  const v = -side * (thickness / 2 + pin);
  const leaf = new RoundedBoxGeometry(width, h, thickness, 1, 0.002).translate(
    u,
    h / 2,
    v,
  );
  const panel = new T.Mesh(
    surfaceUV(leaf, "grain", true),
    palette.get("#a16c47", "grain"),
  );
  panel.name = "Door_leaf";
  panel.castShadow = panel.receiveShadow = true;
  pivot.add(panel);

  const fittings: T.BufferGeometry[] = [];
  const barrel = Math.min(0.095, h / 6);
  for (const fraction of [0.12, 0.5, 0.88]) {
    const y = h * fraction;
    fittings.push(
      new T.CylinderGeometry(pin, pin, barrel, 12).translate(0, y, 0),
    );
    fittings.push(
      new T.BoxGeometry(pin * 4, barrel * 0.8, pin * 1.3).translate(
        -hinge * pin * 3,
        y,
        -side * pin * 0.35,
      ),
    );
  }
  const handleY = Math.min(1 - undercut, h * 0.55);
  const radius = Math.min(0.027, width / 10, h / 10);
  const latch = u - hinge * (width / 2 - Math.min(0.067, width / 4));
  const lever = Math.min(0.125, width * 0.44);
  for (const face of [-1, 1]) {
    const surface = v + (face * thickness) / 2;
    for (const [r, length, center] of [
      [radius, 0.007, 0.0035],
      [radius * 0.36, 0.037, 0.0255],
    ]) {
      fittings.push(
        new T.CylinderGeometry(r, r, length, 16)
          .rotateX(Math.PI / 2)
          .translate(latch, handleY, surface + face * center),
      );
    }
    fittings.push(
      new T.BoxGeometry(lever, radius * 0.65, 0.016).translate(
        latch + hinge * (lever / 2 - radius * 0.4),
        handleY,
        surface + face * 0.052,
      ),
    );
  }
  const hardware = new T.Mesh(
    mergeGeometries(fittings.map((part) => surfaceUV(part, "metal"))),
    palette.get("#b79051", "metal"),
  );
  hardware.name = "Door_hardware";
  hardware.castShadow = hardware.receiveShadow = true;
  pivot.add(hardware);
  for (const part of fittings) part.dispose();
}
