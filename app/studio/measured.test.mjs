import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cutRects,
  drawArea,
  editWalls,
  emptyPlan,
  expandLot,
  floorRects,
  resize,
  wallRects,
} from "./levels.ts";
import { gridCoordinate, strokeRect, rasterRect } from "./measured.ts";
import { autoSlab } from "./architecture.ts";
import { footprint } from "./footprint.ts";
import { example, solids } from "./plan.ts";

const area = (rects) => rects.reduce((sum, [, , w, h]) => sum + w * h, 0);
function near(value, expected) {
  assert.ok(
    Math.abs(value - expected) < 1e-7,
    `${value} differs from ${expected}`,
  );
}

test("snap and drawn wall thickness remain independent of the raster", () => {
  const unit = 0.2;
  const start = gridCoordinate(10.48, 100, unit, true);
  assert.equal(start, 10.5);
  assert.equal(gridCoordinate(10.48, 100, unit, false), 10.48);
  const blank = emptyPlan({ w: 100, h: 100 });
  const stroke = strokeRect(blank, [start, 9.5], [49, 9.5], "wall", 0.1 / unit);
  const drawn = editWalls(blank, [stroke]);
  assert.equal(wallRects(drawn)[0][3] * unit, 0.1);
  assert.ok(drawn.pixels.includes(1));
  assert.ok(!blank.pixels.includes(1));
  const edge = strokeRect(blank, [100, 20], [100, 50], "wall", 0.16 / unit);
  near(edge[2] * unit, 0.16);
  near(edge[0] + edge[2], 100);
  const room = strokeRect(blank, [10, 20], [45, 40], "area", 0.5);
  assert.deepEqual(room, [10, 20, 35, 20]);
});

test("wall intersections are disjoint and erasing does not mutate undo states", () => {
  const blank = emptyPlan({ w: 100, h: 100 });
  const first = editWalls(blank, [[10, 20, 60, 0.5]]);
  const tee = editWalls(first, [[24.5, 20, 0.5, 40]]);
  near(area(wallRects(tee)), 30 + 20 - 0.25);
  const opening = editWalls(tee, [[27, 19, 4.5, 2]], true);
  near(area(wallRects(opening)), area(wallRects(tee)) - 4.5 * 0.5);
  assert.deepEqual(wallRects(first), [[10, 20, 60, 0.5]]);
  assert.equal(tee.pixels[20 * 100 + 30], 1);
  assert.equal(opening.pixels[20 * 100 + 30], 0);
  const cut = cutRects([[10, 10, 6, 6]], [11, 11, 4, 3]);
  assert.equal(cut.length, 4);
  near(area(cut), 24);
});

test("subpixel partitions close a room without growing its slab", () => {
  const plan = drawArea(
    emptyPlan({ w: 100, h: 100 }),
    20,
    [30, 35, 20, 15],
    "Room",
    0.5,
  );
  assert.deepEqual(rasterRect(plan, [49.5, 35, 0.5, 15]), [49, 35, 1, 15]);
  const base = footprint(plan, 20);
  assert.ok(base.closed);
  assert.deepEqual(base.rect, [30, 35, 20, 15]);
  assert.deepEqual(autoSlab(plan, wallRects(plan), base.mask), [
    [30, 35, 20, 15],
  ]);
  assert.equal(floorRects(plan), undefined);
  const terrace = drawArea(plan, 20, [50, 43, 2.5, 4], "Floor", 0.5);
  near(area(floorRects(terrace)), 310);
});

test("lot expansion preserves measured walls, slabs, voids and item positions", () => {
  const blank = emptyPlan({ w: 400, h: 300 });
  const walls = editWalls(blank, [[20, 20, 120, 0.1 / 0.03]]);
  const patio = drawArea(walls, 12, [30, 40, 120.5, 130.5], "Floor", 5);
  const plan = drawArea(patio, 12, [40, 50, 44.25, 68], "Void", 5);
  plan.items = [{ kind: "Door", x: 70.5, y: 21.5, turn: 0, scale: 1 }];
  const [wide] = expandLot([{ plan }], 12, 400, 400);
  const unit = 400 / wide.plan.w;
  near(wallRects(wide.plan)[0][3] * unit, 0.1);
  near(
    area(floorRects(wide.plan)) * unit ** 2,
    (120.5 * 130.5 - 44.25 * 68) * 0.03 ** 2,
  );
  near(wide.plan.items[0].x * unit - 200, 70.5 * 0.03 - 6);
  near(wide.plan.items[0].y * unit - 200, 21.5 * 0.03 - 4.5);
  assert.ok(!wide.plan.floor.every(Boolean));
  assert.equal(wide.plan.items[0].scale, 1);
  const [scaled] = resize([wide], 1.5);
  near(wallRects(scaled.plan)[0][3] * unit * 1.5, 0.15);
  assert.equal(scaled.plan.items[0].scale, 1.5);
  assert.equal(wide.plan.items[0].scale, 1);
  near(area(floorRects(patio)), 120.5 * 130.5);
});

test("legacy raster walls and floors stay editable", () => {
  const original = example();
  original.floor = original.pixels.slice();
  const reference = solids(original);
  assert.deepEqual(wallRects(original), reference);
  assert.deepEqual(floorRects(original), reference);
  const updated = editWalls(original, [[0, 0, 400, 300]], true);
  assert.equal(wallRects(updated).length, 0);
  assert.ok(original.pixels.includes(1));
});
