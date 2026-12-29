import assert from "node:assert/strict";
import { test } from "node:test";
import { item } from "./objects.ts";
import { buildStair, slabThickness, stairFlight, stairVoid } from "./stairs.ts";

function near(a, b) {
  assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`);
}

test("stairs respond to storey height and preserve a short drawn run", () => {
  const stair = { ...item("Stairs", 24, 41), span: [1, 3.6] };
  const short = stairFlight(stair, 2.8, true);
  near(short.rise, 2.8 + slabThickness);
  near(short.run, 3.6);
  assert.match(short.warning, /Short stair run/);
  const full = stairFlight(item("Stairs", 24, 41), 2.8, true);
  assert.equal(full.warning, null);
  near(full.riser * full.risers, full.rise);
  near(full.tread * full.risers, full.run);
  assert.ok(full.riser >= 0.16 && full.riser <= 0.18);
  assert.ok(full.tread >= 0.26 && full.tread <= 0.3);
  assert.ok(stairFlight(stair, 3.4, true).risers > short.risers);
  const isolated = stairFlight(stair, 2.8, false);
  near(isolated.rise + isolated.riser, 2.8);
  assert.match(isolated.warning, /floor above/);
});

test("rotated stair edges match the unrounded opening and form a closed shell", () => {
  for (let turn = 0; turn < 4; turn++) {
    const stair = {
      ...item("Stairs", 16.5, 23.75, turn, 1.2),
      span: [1.12, 4.08],
    };
    const unit = 0.2;
    const [x, z, w, d] = stairVoid(stair, unit);
    const flight = stairFlight(stair, 3.05, true);
    const edges = new Map();
    const points = [];
    const batch = {
      triangles(color, positions, surface) {
        if (surface === "grain")
          assert.equal(positions.length, 18 * flight.risers);
        for (let i = 0; i < positions.length; i += 9) {
          const p = [0, 3, 6].map((j) => positions.slice(i + j, i + j + 3));
          points.push(...p);
          for (let j = 0; j < 3; j++) {
            const a = p[j].join(",");
            const b = p[(j + 1) % 3].join(",");
            assert.notEqual(a, b);
            const key = a + "/" + b;
            assert.ok(
              !edges.has(key),
              "duplicate face or inconsistent winding",
            );
            edges.set(key, b + "/" + a);
          }
        }
      },
    };
    buildStair(batch, stair, stair.x * unit, stair.y * unit, 3.05, true);
    for (const reverse of edges.values())
      assert.ok(edges.has(reverse), "unmatched edge");
    for (const [axis, min, max] of [
      [0, x * unit, (x + w) * unit],
      [1, 0, 3.05 + slabThickness],
      [2, z * unit, (z + d) * unit],
    ]) {
      const values = points.map((p) => p[axis]);
      near(Math.min(...values), min);
      near(Math.max(...values), max);
    }
    const top = points.filter((p) => p[1] === flight.rise);
    const direction = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ][turn];
    for (const [px, , pz] of top) {
      const advance =
        (px - stair.x * unit) * direction[0] +
        (pz - stair.y * unit) * direction[1];
      assert.ok(advance >= flight.run / 2 - flight.tread - 1e-8);
    }
  }
});
