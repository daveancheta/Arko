import { test } from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { shell } from "./architecture.ts";
import { contactArea, spans, wallUVs } from "./occlusion.ts";

test("wall shading follows inward corners, leaving jambs and exterior edges clear", () => {
  const room = [
    [0, 0, 6, 0.25],
    [0, 0, 0.25, 4],
    [5.75, 0, 0.25, 4],
  ];
  const window = { rect: [2, 0, 1, 0.25], sill: 0.9, head: 2.1 };
  const vertices = shell(room, 0, 3, [window], 1, 0, 0);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  const uv = wallUVs(geometry, 3, true);
  const { position, normal } = geometry.attributes;
  assert.equal(uv.length, 2 * position.count);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i);
    const cap = normal.getY(i) !== 0;
    const inside = !cap && (x === 0.25 || x === 5.75) && z === 0.25;
    // A strip boundary is the shaded end, its midpoint the unshaded area.
    const u = uv[i * 2] * spans.length;
    const distance = Math.abs(u - Math.round(u));
    assert.ok(Math.abs(distance - (inside ? 0 : 0.5)) < 1e-5);
    const v = cap ? 0.5 : position.getY(i) / 3;
    assert.ok(Math.abs(v - uv[i * 2 + 1]) < 1e-5);
  }
});

test("contact detail stays aligned and bounded after extending the lot to 16 ha", () => {
  const house = [0, 0, 12, 9];
  const original = contactArea(house, [house], 1);
  const moved = [388, 391, 24, 18];
  const wide = contactArea(moved, [moved, [680, 770, 2, 2]], 0.5);
  assert.equal(original.width, wide.width);
  assert.equal(original.depth, wide.depth);
  assert.ok(Math.abs(original.scale - wide.scale) < 1e-5);
  assert.ok(wide.scale > 70);
  assert.ok(Math.abs(wide.x - original.x - 194) < 1e-5);
  assert.ok(Math.abs(wide.z - original.z - 195.5) < 1e-5);
  for (const rect of [[0, 0, 400, 1], [0, 0, 1, 400]]) {
    const { width, depth } = contactArea(rect, [rect], 1);
    assert.ok(width > 0 && width <= 1024 && depth > 0 && depth <= 1024);
  }
});
