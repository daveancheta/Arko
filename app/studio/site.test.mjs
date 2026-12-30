import { test } from "node:test";
import assert from "node:assert/strict";
import { item, furnished } from "./objects.ts";
import { example } from "./plan.ts";
import { expandLot } from "./levels.ts";
import { structure } from "./structure.ts";
import {
  available,
  perimeter,
  reserveExit,
  reserveObjects,
  streetCentre,
} from "./site.ts";

function site() {
  return {
    left: -6,
    right: 6,
    back: -4.5,
    front: 4.5,
    entry: null,
    reserved: [],
    exits: [],
  };
}

test("landscaping leaves space at each perimeter door, including wide and side entrances", () => {
  const lot = site();
  reserveExit(lot, 2, 4.4, 1, false);
  reserveExit(lot, -3, 4.4, 2.5, false);
  reserveExit(lot, 1, -4.4, 1, false);
  reserveExit(lot, -5.9, -2, 1, true);
  reserveExit(lot, 5.9, 0, 1, true);
  reserveExit(lot, 0, 0, 1, false);
  assert.equal(lot.exits.length, 5);
  assert.equal(lot.entry, -3);
  for (const [x, z] of [
    [2, 6],
    [-4.5, 8],
    [1, -7],
    [-8, -2],
    [9, 0],
  ])
    assert.equal(available(lot, x, z, 0.35), false);
  assert.ok(available(lot, -3, 7, 0.9, 1.5, true));
  assert.ok(available(lot, 5, 7, 0.4));
});

test("respects a rotated outdoor object, including custom size and scale", () => {
  const lot = site();
  const items = [
    { ...item("Pool", 120, 200, 1, 1.5), span: [4, 6] },
    item("Sofa", 120, 120),
    item("Window", 120, 165),
  ];
  const snapshot = structuredClone(items);
  reserveObjects(lot, items, 0.1, 24, 24);
  assert.deepEqual(lot.reserved, [[-4.5, 5, 9, 6]]);
  assert.equal(available(lot, 4.4, 7, 0.1, 0.1, true), false);
  assert.ok(available(lot, 5.6, 6, 0.5));
  assert.ok(streetCentre(lot) - 4.88 > 11);
  assert.deepEqual(items, snapshot);
});

test("planting is deterministic, offset with the building and capped on hectare-sized plots", () => {
  const lot = site(),
    offset = { ...lot, left: 32, right: 44, back: 10, front: 19 };
  const samples = perimeter(lot, 0.54, 108);
  assert.deepEqual(samples, perimeter(lot, 0.54, 108));
  const moved = perimeter(offset, 0.54, 108);
  assert.equal(moved.length, samples.length);
  for (const [i, p] of samples.entries()) {
    assert.equal(Math.abs(p.dx) + Math.abs(p.dz), 1);
    assert.ok(Math.abs(moved[i].x - p.x - 38) < 1e-6);
    assert.ok(Math.abs(moved[i].z - p.z - 14.5) < 1e-6);
  }
  for (const right of [0.5, 12, 200, 400]) {
    const big = { ...lot, left: 0, right, back: 0, front: 400 };
    assert.ok(perimeter(big, 0.54, 108).length <= 108);
    assert.ok(perimeter(big, 1, 60).length <= 60);
  }
});

test("Garden House keeps the same front path after expanding the lot", () => {
  const plan = furnished(example());
  const [large] = expandLot([{ plan, height: 3.05 }], 12, 400, 400);
  for (const [floor, width] of [
    [plan, 12],
    [large.plan, 400],
  ]) {
    const lot = site();
    const { cuts, unit } = structure(floor, width, 3.05);
    for (const {
      item,
      rect: [x, z, w, d],
    } of cuts) {
      if (item.kind === "Door")
        reserveExit(
          lot,
          (x + w / 2) * unit - width / 2,
          (z + d / 2 - floor.h / 2) * unit,
          (item.turn % 2 ? d : w) * unit,
          !!(item.turn % 2),
        );
    }
    reserveObjects(lot, floor.items, unit, width, unit * floor.h);
    assert.equal(lot.exits.length, 1);
    assert.ok(Math.abs(lot.entry - 2.43) < 0.001);
    assert.ok(available(lot, lot.entry, lot.front + 3.32, 0.9, 1.73, true));
    assert.equal(streetCentre(lot), 14.5);
  }
});
