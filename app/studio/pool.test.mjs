import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { poolWater } from "./objects.ts";
import { addWater } from "./pool.ts";

test("water and optical basin fit the rotated, resized coping", () => {
  for (const turn of [0, 1, 2, 3]) {
    const house = new T.Group();
    addWater(house, 7, -3, 2.85, 6.55, turn);
    const mesh = house.children[0];
    const box = new T.Box3().setFromObject(mesh);
    const spans = [2.85 * poolWater.width, 6.55 * poolWater.depth];
    if (turn % 2) spans.reverse();
    const size = box.getSize(new T.Vector3());
    assert.ok(Math.abs(size.x - spans[0]) < 1e-5);
    assert.ok(Math.abs(size.z - spans[1]) < 1e-5);
    const center = box.getCenter(new T.Vector3());
    assert.ok(center.distanceTo(new T.Vector3(7, poolWater.height, -3)) < 1e-5);

    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    mesh.material.onBeforeCompile(shader);
    assert.deepEqual(shader.uniforms.poolHalf.value.toArray(), spans.map(n => n / 2));
    assert.match(shader.vertexShader, /poolPoint =/);
    assert.match(shader.fragmentShader, /refract\(/);
    mesh.material.time.value = 3;
    assert.equal(shader.uniforms.rippleTime.value, 3);
  }
});
