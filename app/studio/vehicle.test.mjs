import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { sizes } from "./objects.ts";
import { vehicle } from "./vehicle.ts";

for (const kind of ["Car", "SUV"]) {
  test(kind + " stays grounded and fits its plan at every rotation", () => {
    const [w, d] = sizes[kind];
    for (let turn = 0; turn < 4; turn++) {
      const meshes = [];
      const batch = {
        put(g) {
          meshes.push(g.index ? g.toNonIndexed() : g);
        },
      };
      const scale = 0.7 + turn * 0.2;
      vehicle(batch, kind, 3, -6, turn, w * scale, d * scale);
      const model = mergeGeometries(meshes);
      model.computeBoundingBox();
      const { min, max } = model.boundingBox;
      const [a, b] = turn % 2 ? [d, w] : [w, d];
      assert.ok(Math.abs(min.y) < 1e-6);
      assert.ok(max.y > scale * (kind === "SUV" ? 1.8 : 1.2));
      assert.ok(min.x >= 3 - a * scale / 2 && max.x <= 3 + a * scale / 2);
      assert.ok(min.z >= -6 - b * scale / 2 && max.z <= -6 + b * scale / 2);
      assert.ok(max.x - min.x > a * scale * 0.97);
      assert.ok(max.z - min.z > b * scale * 0.97);
      assert.ok(model.attributes.normal.array.every(Number.isFinite));
    }
  });
}
