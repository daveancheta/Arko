import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { projectUV } from "./mapping.ts";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} vs ${b}`);

test("slab pieces share an origin and keep the same tile width across a doorway", () => {
  const slab = (x) => {
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new Float32BufferAttribute([x, 0, -1.2, x + 0.6, 0, -1.2, x, 0, 0], 3),
    );
    return projectUV(g, 0.6).attributes.uv;
  };
  const left = slab(1.2),
    right = slab(1.8);
  near(left.getX(0), 2);
  near(left.getY(0), -2);
  near(left.getX(1), right.getX(0));
  near(left.getY(1), right.getY(0));
  near(right.getX(1) - right.getX(0), 1);
});

test("every box face has metric UVs, including vertical grain and angled planes", () => {
  for (const indexed of [true, false]) {
    const box = new BoxGeometry(2, 3, 0.1).rotateY(0.65).translate(2, 1, 0);
    const g = indexed ? box : box.toNonIndexed();
    const { position, normal, uv } = g.attributes;
    const index = g.index;
    g.setAttribute("uv1", uv.clone());
    g.setAttribute("uv2", uv.clone());
    const original = uv.clone();
    assert.equal(projectUV(g, 2, true), g);
    assert.equal(g.index, index);
    assert.equal(g.attributes.position, position);
    assert.equal(g.attributes.normal, normal);
    assert.deepEqual(g.attributes.uv1.array, original.array);
    assert.deepEqual(g.attributes.uv2.array, original.array);
    for (let i = 0; i < (index?.count ?? position.count); i++) {
      const j = index?.getX(i) ?? i;
      const next = i % 3 === 2 ? i - 2 : i + 1;
      const k = index?.getX(next) ?? next;
      const edge = new Vector3()
        .fromBufferAttribute(position, j)
        .distanceTo(new Vector3().fromBufferAttribute(position, k));
      const texture = new Vector2()
        .fromBufferAttribute(uv, j)
        .distanceTo(new Vector2().fromBufferAttribute(uv, k));
      near(texture * 2, edge);
      if (Math.abs(normal.getY(j)) < 0.01)
        near(uv.getX(j), position.getY(j) / 2);
    }
  }
});

test("a distant bevel stays within its own face instead of streaking across the grain", () => {
  const g = new RoundedBoxGeometry(0.3, 0.5, 0.4, 2, 0.05).translate(
    -23,
    2,
    16,
  );
  const { position, uv } = projectUV(g, 1).attributes;
  for (let i = 0; i < position.count; i++) {
    const j = i % 3 === 2 ? i - 2 : i + 1;
    const edge = new Vector3()
      .fromBufferAttribute(position, i)
      .distanceTo(new Vector3().fromBufferAttribute(position, j));
    const texture = new Vector2()
      .fromBufferAttribute(uv, i)
      .distanceTo(new Vector2().fromBufferAttribute(uv, j));
    assert.ok(texture <= edge + 1e-5 && texture >= edge * 0.5);
  }
});

test("a scaled and rotated cylinder unwraps by distance along the ring and axis", () => {
  const g = new CylinderGeometry(1, 1, 1, 16)
    .scale(0.4, 1.5, 0.2)
    .rotateX(Math.PI / 2);
  const { position, uv } = projectUV(g, 0.5).attributes;
  for (let i = 1; i <= 16; i++) {
    const chord = new Vector3()
      .fromBufferAttribute(position, i)
      .distanceTo(new Vector3().fromBufferAttribute(position, i - 1));
    near((uv.getX(i) - uv.getX(i - 1)) * 0.5, chord);
    near(uv.getY(i + 17) - uv.getY(i), 3);
  }
  assert.ok(uv.array.every(Number.isFinite));
});
