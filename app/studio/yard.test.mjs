import { test } from "node:test";
import assert from "node:assert/strict";
import { region } from "./architecture.ts";
import { courtyard } from "./courtyard.ts";
import { copyStorey, emptyPlan, expandLot } from "./levels.ts";
import { furnished, item } from "./objects.ts";
import { example } from "./plan.ts";
import { available, reserveApproach } from "./site.ts";
import { measureLevel, structure } from "./structure.ts";
import { canStand, walkSpace } from "./walk.ts";
import {
  clearYard,
  frontPorch,
  paintYard,
  yardAreas,
  yardPlacement,
} from "./yard.ts";

const garden = { plan: furnished(example()), width: 12, height: 3.05 };
const lot = () => ({ ...emptyPlan({ w: 120, h: 100 }), yard: [] });
const area = (rects) => rects.reduce((sum, [, , w, h]) => sum + w * h, 0);

test("clearing a garden retains the underlying house and indoor objects", () => {
  const { plan } = courtyard(garden);
  const cleared = clearYard(plan);
  assert.equal(cleared.pixels, plan.pixels);
  assert.equal(cleared.walls, plan.walls);
  assert.deepEqual(cleared.yard, []);
  assert.equal(cleared.items.length, garden.plan.items.length);
  assert.ok(plan.items.length > cleared.items.length && plan.yard.length > 0);
});

test("surface painting clips, replaces and restores lawn without overlapping faces", () => {
  const first = paintYard(lot(), "Patio", [-10, 0, 70, 100]);
  const second = paintYard(first, "Deck", [20, 10, 60, 80]);
  const final = paintYard(second, "Lawn", [30, 20, 5, 10]);
  const areas = yardAreas(final, []);
  assert.equal(area(areas.get("Patio")), 2800);
  assert.equal(area(areas.get("Deck")), 4750);
  assert.equal(area(areas.get("Lawn")), 4450);
  assert.equal(area(region([...areas.values()].flat())), 12000);
  assert.deepEqual(first.yard, [{ kind: "Patio", rect: [0, 0, 60, 100] }]);
  assert.equal(paintYard(final, "Path", [200, 20, 10, 10]), final);
});

test("walls and porch clip the garden without changing structure or drawing an indoor floor on a bare lot", () => {
  assert.deepEqual(measureLevel(lot(), 12, 3).floor, []);
  const { plan, width } = courtyard(garden);
  const layout = measureLevel(plan, width, garden.height);
  const porch = frontPorch(layout, garden.height);
  assert.ok(porch);
  const protectedArea = [...layout.support, porch];
  assert.equal(paintYard(plan, "Deck", porch, protectedArea), plan);
  assert.equal(paintYard(plan, "Path", layout.site, protectedArea), plan);
  const patio = paintYard(plan, "Patio", [0, 0, plan.w, plan.h]);
  const surfaces = yardAreas(patio, layout.support, porch);
  const squareMetres = area(surfaces.get("Patio")) * layout.unit ** 2;
  assert.ok(Math.abs(squareMetres - (24 * 19 - 12 * 9 - 3.14 * 1.59)) < 1e-5);
  assert.equal(area(surfaces.get("Lawn")), 0);
  assert.deepEqual(
    measureLevel(patio, width, garden.height).floor,
    layout.floor,
  );
  assert.deepEqual(
    layout.site.map((n) => n * layout.unit),
    [6, 5, 12, 9],
  );
});

test("generated shrubs leave clear approaches to paths at each edge of a lot", () => {
  const site = {
    left: -6,
    right: 6,
    back: -5,
    front: 5,
    exits: [],
    reserved: [],
  };
  reserveApproach(site, [-6, 1, 12, 1]);
  reserveApproach(site, [0, -5, 1, 10]);
  for (const [x, z] of [
    [-7, 1.5],
    [7, 1.5],
    [0.5, 6],
    [0.5, -6],
  ])
    assert.equal(available(site, x, z, 0.4), false);
  assert.equal(available(site, 3, 6, 0.4), true);
});

test("expansion preserves the size and position of painted surfaces in metres, copying a floor leaves the yard behind", () => {
  const { plan, width } = courtyard(garden);
  const [larger] = expandLot([{ plan }], width, 100, 100);
  function measured(patch, plan, width) {
    const [x, z, w, d] = patch.rect;
    return [x - plan.w / 2, z - plan.h / 2, w, d].map((v) =>
      ((v * width) / plan.w).toFixed(4),
    );
  }
  for (const [index, patch] of plan.yard.entries())
    assert.deepEqual(
      measured(patch, plan, width),
      measured(larger.plan.yard[index], larger.plan, 100),
    );
  assert.equal(copyStorey(plan, false).yard, undefined);
  assert.deepEqual(
    copyStorey(plan, false).items,
    plan.items.filter((o) => !o.outdoor),
  );
});

test("outdoor objects respect the lot edge, rotation and building footprint", () => {
  const { plan, width } = courtyard(garden);
  const layout = measureLevel(plan, width, garden.height);
  for (const o of plan.items.filter((o) => o.outdoor))
    assert.equal(yardPlacement(plan, layout, o), "", o.kind);
  const at = (x, y, turn = 0) =>
    item("Pool", x / layout.unit, y / layout.unit, turn);
  assert.match(yardPlacement(plan, layout, at(1, 3)), /lot/);
  assert.match(yardPlacement(plan, layout, at(12, 9)), /building/);
  assert.equal(yardPlacement(plan, layout, at(4, 8)), "");
  assert.match(yardPlacement(plan, layout, at(4, 8, 1)), /building/);
  const light = item("Path light", 14.4 / layout.unit, 14.7 / layout.unit);
  assert.match(
    yardPlacement(plan, layout, light, frontPorch(layout, garden.height)),
    /porch/,
  );
});

test("walkers stay on the lot, pass beneath pergolas and trees, and avoid pools and posts", () => {
  const plan = {
    ...lot(),
    items: [
      item("Pergola", 60, 50),
      item("Tree", 25, 50),
      item("Pool", 100, 50),
    ],
  };
  const space = walkSpace(structure(plan, 12, 3), plan, 3);
  for (const [x, z] of [
    [0, 0],
    [-2.6, 0],
    [0, 4.5],
  ])
    assert.ok(canStand(space, [], x, z));
  for (const [x, z] of [
    [1.38, 1.38],
    [-3.5, 0],
    [4, 0],
    [0, 5.1],
  ])
    assert.ok(!canStand(space, [], x, z));
});

test("the courtyard entrance connects to its front path while exterior walls stay solid", () => {
  const { plan, width } = courtyard(garden);
  const layout = structure(plan, width, garden.height);
  const space = walkSpace(layout, plan, garden.height, [0.86, 4.5, 3.14, 1.59]);
  for (let z = 4.2; z < 9.2; z += 0.1) assert.ok(canStand(space, [], 2.43, z));
  assert.equal(canStand(space, [], 0, 4.4), false);
});
