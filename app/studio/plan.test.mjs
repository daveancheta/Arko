import {
  drawArea,
  emptyPlan,
  levels,
  focus,
  resize,
  lotGrid,
  expandLot,
} from "./levels.ts";
import { estimateTilt } from "./sheet.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { detect, example, paint, solids, joinFaces } from "./plan.ts";
import {
  aperture,
  bounds,
  furnished,
  opening,
  item,
  parts,
  sizes,
  recognize,
  snap,
} from "./objects.ts";
import { footprint, walkStart } from "./footprint.ts";

test("hectare lots bound memory and preserve the house on every floor", () => {
  assert.deepEqual(lotGrid(100, 100), { w: 2000, h: 2000, unit: 0.05 });
  assert.equal(lotGrid(400, 400).w, 2000);
  assert.throws(() => lotGrid(0, 100));
  assert.throws(() => lotGrid(401, 100));
  const plan = furnished(example());
  const upper = emptyPlan(plan);
  upper.floor = plan.pixels.slice();
  const [ground, next] = expandLot([{ plan }, { plan: upper }], 12, 100, 100);
  const site = footprint(ground.plan, 100);
  assert.equal(site.closed, true);
  assert.deepEqual(site.rect, [880, 910, 240, 180]);
  assert.deepEqual(next.plan.floor, ground.plan.pixels);
  assert.equal(ground.plan.items[0].scale, plan.items[0].scale);
  assert.equal(plan.w, 400);
  assert.throws(() => expandLot([{ plan }], 12, 11, 10));
});

test("boxes cover each wall pixel exactly once after cutting an opening", () => {
  const plan = example();
  paint(plan, [10, -2, 35, 12], true);
  assert.equal(plan.pixels[10], 0);
  assert.equal(plan.pixels[45], 1);
  const coverage = new Uint8Array(plan.pixels.length);
  for (const [x, y, w, h] of solids(plan)) {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) coverage[row * plan.w + col]++;
    }
  }
  assert.deepEqual(coverage, plan.pixels);
});

test("detect both orientations at image edges and ignore thin guides", () => {
  const width = 60,
    height = 40;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y >= 37 || x >= 57 || x === 20)
        data.fill(80, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  assert.deepEqual(solids(detect({ width, height, data }, 140)), [
    [57, 0, 3, 37],
    [0, 37, 60, 3],
  ]);
  assert.deepEqual(solids(detect({ width, height, data }, 70)), []);
});

test("every catalog entry produces finite geometry", () => {
  for (const kind of Object.keys(sizes)) {
    const model = parts(item(kind, 0, 0).kind, 2.8);
    assert.ok(model.length);
    for (const part of model) {
      assert.ok(part.slice(1, 7).every(Number.isFinite));
      assert.ok(part.slice(4, 7).every((n) => n > 0));
    }
  }
});
test("separate bed symbol from walls and recognize a door gap", () => {
  const width = 200,
    height = 140;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const bed =
        x >= 20 &&
        x < 48 &&
        y >= 30 &&
        y < 65 &&
        (x < 22 || x >= 46 || y < 32 || y >= 63);
      if (bed || (y < 4 && (x < 100 || x >= 115)))
        data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  const plan = recognize(detect({ width, height, data }, 140), 12, 140);
  assert.deepEqual(
    plan.items.map((o) => o.kind),
    ["Bed", "Door"],
  );
  assert.equal(plan.pixels[30 * width + 20], 0);
  assert.equal(plan.pixels[0], 1);
});

function blank(w = 120, h = 100) {
  return { w, h, pixels: new Uint8Array(w * h) };
}
test("cropped L-shaped footprint keeps the recess and removes image margins", () => {
  const p = blank();
  for (const r of [
    [10, 10, 100, 3],
    [10, 10, 3, 80],
    [107, 10, 3, 40],
    [60, 47, 50, 3],
    [60, 47, 3, 43],
    [10, 87, 25, 3],
    [45, 87, 18, 3],
  ])
    paint(p, r);
  const original = p.pixels.slice();
  const result = footprint(p, 12);
  assert.deepEqual(result.rect, [10, 10, 100, 80]);
  assert.equal(result.closed, true);
  assert.equal(result.mask[80 * p.w + 20], 1);
  assert.equal(result.mask[80 * p.w + 95], 0);
  assert.equal(result.mask[89 * p.w + 39], 1);
  assert.ok(result.coverage < 0.9);
  assert.deepEqual(p.pixels, original);
});
test("a narrow room surrounded by large paper margins still gets a floor", () => {
  const p = blank();
  for (const r of [
    [25, 10, 70, 2],
    [25, 87, 70, 2],
    [25, 10, 2, 79],
    [93, 10, 2, 79],
    [46, 10, 2, 79],
    [67, 10, 2, 79],
  ])
    paint(p, r);
  const result = footprint(p, 10);
  assert.equal(result.closed, true);
  assert.deepEqual(result.rect, [25, 10, 70, 79]);
  assert.equal(result.coverage, 1);
});
test("incomplete sketches have a full work surface but no false enclosure", () => {
  const p = blank();
  paint(p, [16, 22, 92, 3]);
  const result = footprint(p, 12);
  assert.equal(result.closed, false);
  assert.ok(result.mask.every((value) => value === 1));
});
test("door and glazing cut through a thick wall on both axes", () => {
  const p = blank();
  paint(p, [3, 3, 4, 90]);
  paint(p, [3, 95, 110, 5]);
  const o = snap(p, item("Door", 7, 47), 12 / p.w);
  assert.equal(o.turn, 1);
  const v = aperture(p, o, 12 / p.w);
  assert.equal(v[0], 3);
  assert.equal(v[2], 4);
  paint(p, v, true);
  assert.ok(!p.pixels.slice(47 * p.w, 47 * p.w + 10).includes(1));
  const horizontal = aperture(p, item("Glass wall", 61, 98), 12 / p.w);
  assert.deepEqual([horizontal[1], horizontal[3]], [95, 5]);
});
test("an opening stays put off a wall and an out-of-bounds cut never wraps into another row", () => {
  const p = blank();
  const o = item("Window", 60, 50);
  assert.deepEqual(snap(p, o, 0.1), o);
  assert.deepEqual(aperture(p, o, 0.1), bounds(o, 0.1));
  paint(p, [-14, 8, 8, 3]);
  assert.ok(!p.pixels.includes(1));
});
test("walk start avoids walls, furniture and exterior padding", () => {
  const p = blank();
  const inside = p.pixels.slice();
  for (let y = 10; y < 90; y++) inside.fill(1, y * p.w + 15, y * p.w + 101);
  paint(p, [45, 0, 10, 100]);
  const near = { x: 50, y: 50 };
  const start = walkStart(p, inside, 12, [[30, 30, 15, 40]], near);
  assert.ok(start.x >= 55 && start.x < 101);
  assert.ok(!p.pixels[start.y * p.w + start.x]);
});
test("minimum stroke filters thin annotation lines", () => {
  const data = new Uint8ClampedArray(100 * 80 * 4).fill(255);
  function dark(y) {
    data.fill(0, (y * 100 + 10) * 4, (y * 100 + 90) * 4);
  }
  dark(2);
  dark(19);
  dark(20);
  dark(21);
  dark(22);
  const image = { data, width: 100, height: 80 };
  assert.equal(solids(detect(image, 145, 1)).length, 2);
  assert.deepEqual(solids(detect(image, 145, 3)), [[10, 19, 80, 4]]);
});
test("Garden House keeps dining and kitchen fixtures outside the bathroom", () => {
  const plan = furnished(example());
  const inBath = (o) => o.x < 145 && o.y >= 185;
  const fixtures = plan.items.filter(inBath).map((o) => o.kind);
  for (const kind of ["Bath", "Shower", "Vanity", "Toilet"])
    assert.ok(fixtures.includes(kind), kind);
  for (const kind of ["Dining table", "Chair", "Sink", "Island", "Stove"]) {
    const items = plan.items.filter((o) => o.kind === kind);
    assert.ok(items.length && items.every((o) => o.x > 151 && o.y < 161), kind);
  }
});

test("Garden House furniture clears the walls and other furniture", () => {
  const plan = furnished(example());
  const occupied = plan.pixels.slice();
  for (const o of plan.items) {
    if (
      opening(o) ||
      ["Rug", "Timber screen", "Limestone panel"].includes(o.kind)
    )
      continue;
    const [x, y, w, h] = bounds(o, 12 / plan.w);
    assert.ok(x >= 0 && y >= 0 && x + w <= plan.w && y + h <= plan.h, o.kind);
    for (let row = y; row < y + h; row++) {
      const start = row * plan.w + x;
      assert.ok(!occupied.subarray(start, start + w).includes(1), o.kind);
      occupied.fill(1, start, start + w);
    }
  }
});

test("sample windows cut every pixel along the perimeter", () => {
  const p = furnished(example());
  for (const o of p.items.filter((o) =>
    ["Window", "High window", "Glass wall"].includes(o.kind),
  )) {
    const r = aperture(p, o, 12 / p.w);
    assert.equal(o.turn % 2 ? r[2] : r[3], 7);
  }
});

test("correct a slightly rotated scan without disturbing an aligned plan", () => {
  const width = 480,
    height = 350;
  for (const degrees of [0, -5.3, 8.6]) {
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const rad = (degrees * Math.PI) / 180,
      c = Math.cos(rad),
      s = Math.sin(rad);
    for (let i = 0; i < width * height; i++) {
      const x = (i % width) - width / 2,
        y = Math.floor(i / width) - height / 2;
      const u = Math.abs(c * x + s * y),
        v = Math.abs(c * y - s * x);
      if (u < 170 && v < 110 && (u > 163 || v > 104 || u < 3 || v < 3))
        data.fill(0, 4 * i, 4 * i + 3);
    }
    const angle = estimateTilt({ width, height, data }, 145);
    assert.ok(
      Math.abs(angle + degrees) < 0.3,
      "correction " + angle + " for " + degrees,
    );
  }
});

test("joining narrow parallel faces preserves door openings and the original mask", () => {
  const p = blank(300, 180);
  for (const y of [25, 30]) {
    paint(p, [0, y, 90, 1]);
    paint(p, [114, y, 186, 1]);
  }
  for (const x of [150, 156]) paint(p, [x, 60, 1, 100]);
  const walls = joinFaces(p, 12);
  assert.equal(walls.pixels[27 * 300 + 30], 1);
  assert.equal(walls.pixels[27 * 300 + 100], 0);
  assert.equal(walls.pixels[83 * 300 + 153], 1);
  assert.equal(p.pixels[27 * 300 + 30], 0);
});

test("manual slabs extend a room and cut a void without mutating its walls", () => {
  const base = emptyPlan({ w: 400, h: 300 });
  const room = drawArea(base, 12, [20, 20, 200, 180], "Room", 5);
  const deck = drawArea(room, 12, [220, 40, 50, 100], "Floor", 5);
  const cut = drawArea(deck, 12, [80, 80, 50, 50], "Void", 5);
  const floor = footprint(cut, 12);
  assert.equal(base.pixels.includes(1), false);
  assert.equal(cut.pixels[20 * 400 + 20], 1);
  assert.equal(floor.mask[60 * 400 + 240], 1);
  assert.equal(floor.mask[100 * 400 + 100], 0);
  assert.equal(deck.floor[100 * 400 + 100], 1);
  assert.equal(floor.mask[50 * 400 + 50], 1);
});
test("stack order, level finishes and shared scale survive switching floors", () => {
  const ground = {
    plan: { ...example(), items: [item("Car", 30, 80)] },
    height: 3,
    wall: "sand",
    finish: "oak",
  };
  const roof = {
    ...ground,
    plan: emptyPlan(ground.plan),
    height: 2.7,
    finish: "stone",
  };
  const stack = levels(focus([ground, roof], 1));
  assert.deepEqual(stack, [ground, roof]);
  const grown = levels(focus(resize(stack, 2), 0));
  assert.equal(grown[0].plan.items[0].scale, 2);
  assert.equal(grown[1].finish, "stone");
  assert.equal(ground.plan.items[0].scale, 1);
});
