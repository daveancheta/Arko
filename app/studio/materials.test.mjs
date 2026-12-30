import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { floors, floorSurface, walls, wallSurface } from "./floors.ts";
import { Finishes, surfaceUV } from "./materials.ts";

test("the floor finishes keep their measured repeat at different slab sizes", () => {
  for (const [name, surface, metres] of [
    ["Natural oak", "wood", 2.4],
    ["Concrete", "concrete", 2.5],
    ["Walnut", "walnut", 4],
    ["Marble tile", "tile", 3],
    ["White marble", "quartz", 2.4],
    ["Woven carpet", "cloth", 0.48],
  ]) {
    assert.equal(floorSurface(floors[name]), surface);
    for (const size of [3, 17]) {
      const slab = new T.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
      const uv = surfaceUV(slab, surface).attributes.uv;
      const a = new T.Vector2().fromBufferAttribute(uv, 0);
      const b = new T.Vector2().fromBufferAttribute(uv, 1);
      assert.ok(Math.abs(a.distanceTo(b) * metres - size) < 1e-5);
    }
  }
});

test("wall swatches select the intended material while keeping paint colors", () => {
  assert.equal(wallSurface(walls.Chalk), "wall");
  assert.equal(wallSurface(walls.Sage), "wall");
  assert.equal(wallSurface(walls["Oak veneer"]), "grain");
  assert.equal(wallSurface(walls["Marble cladding"]), "quartz");
  assert.equal(wallSurface(walls["Brushed concrete"]), "concrete");
});

test("glass stays transparent and nonmetallic with or without GPU textures", () => {
  const palette = new Finishes(undefined, false);
  const pane = palette.get("#9cc2c8", "glass");
  assert.ok(pane.isMeshPhysicalMaterial && pane.transparent);
  assert.equal(pane.depthWrite, false);
  assert.equal(pane.metalness, 0);
  assert.ok(pane.ior > 1 && pane.ior < 2);
  assert.ok(palette.get("#403c35", "steel").metalness > 0.8);
  assert.equal(palette.get("#fffdf6", "paint").metalness, 0);
  palette.dispose();
});

test("the local PBR layers load once, survive material cloning and refresh the scene", async (t) => {
  const requests = new Set();
  const oldImage = globalThis.Image,
    oldDocument = globalThis.document;
  t.after(() => {
    if (oldImage) globalThis.Image = oldImage;
    else delete globalThis.Image;
    if (oldDocument) globalThis.document = oldDocument;
    else delete globalThis.document;
  });
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ fillRect() {} }) }),
  };
  globalThis.Image = class {
    async decode() {
      assert.ok(!requests.has(this.src));
      requests.add(this.src);
      const data = await readFile(
        new URL("../../public" + this.src, import.meta.url),
      );
      assert.equal(data.readUInt16BE(), 0xffd8);
    }
  };
  let refreshes = 0;
  const palette = new Finishes(() => refreshes++);
  const materials = [
    "wood",
    "walnut",
    "tile",
    "grain",
    "concrete",
    "stone",
    "wall",
    "paint",
    "quartz",
    "glass",
    "steel",
    "metal",
  ].map((s) => palette.get("#ffffff", s));
  const oak = materials[0].clone();
  assert.ok(palette.loading);
  assert.equal(palette.get("#ffeedd", "wood").map, oak.map);
  await palette.ready();
  assert.equal(refreshes, 1);
  assert.equal(palette.loading, false);
  assert.ok(oak.map.image.src.includes("oak-color"));
  for (const m of materials) {
    assert.ok(m.roughnessMap.image.src.endsWith("-roughness.jpg"));
    assert.equal(m.roughnessMap.colorSpace, T.NoColorSpace);
    if (m.map) assert.equal(m.map.colorSpace, T.SRGBColorSpace);
    if (m.normalMap) {
      assert.equal(m.normalMap.colorSpace, T.NoColorSpace);
      assert.ok(m.normalMap.image.src.endsWith("-normal.jpg"));
    }
    assert.equal(m.bumpMap, null);
  }
  oak.dispose();
  palette.dispose();
});
