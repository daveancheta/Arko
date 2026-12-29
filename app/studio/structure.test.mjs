import { test } from "node:test";
import assert from "node:assert/strict";
import { region, shell, skirting } from "./architecture.ts";
import { expandLot, drawArea, emptyPlan } from "./levels.ts";
import { example } from "./plan.ts";
import { furnished, item, openingHeights, snap } from "./objects.ts";
import { structure } from "./structure.ts";

function near(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) < 1e-6,
    `${actual} differs from ${expected}`,
  );
}

const area = (rects) => rects.reduce((a, r) => a + r[2] * r[3], 0);

// Check actual triangles, including the orientation of the jambs, heads
// and sills. Interior faces at a shared junction would inflate the area.
function measure(vertices) {
  let volume = 0,
    surface = 0;
  for (let i = 0; i < vertices.length; i += 9) {
    const [a, b, c, d, e, f, g, h, j] = vertices.slice(i, i + 9);
    const x = (e - b) * (j - c) - (f - c) * (h - b);
    const y = (f - c) * (g - a) - (d - a) * (j - c);
    const z = (d - a) * (h - b) - (e - b) * (g - a);
    const size = Math.hypot(x, y, z);
    assert.ok(Number.isFinite(size) && size > 0);
    volume += (a * x + b * y + c * z) / 6;
    surface += size / 2;
  }
  return { volume, surface };
}

test("a tee has no internal partitions or doubled faces", () => {
  const tee = [
    [0, 0, 6, 0.2],
    [2.9, 0, 0.2, 3],
  ];
  const { volume, surface } = measure(shell(tee, 0, 2.8, [], 1, 6, 3));
  const footprint = 6 * 0.2 + 2.8 * 0.2;
  near(volume, footprint * 2.8);
  near(surface, 2 * footprint + 18 * 2.8);
});

test("door thresholds and window reveals cut the measured wall and interior trim", () => {
  const walls = [[0, 0, 6, 0.15]];
  const door = { rect: [1, 0, 0.94, 0.15], sill: 0, head: 2.1 };
  const pane = { rect: [3, 0, 1.6, 0.15], sill: 0.9, head: 2.1 };
  const cuts = [door, pane];
  const { volume, surface } = measure(shell(walls, 0, 2.8, cuts, 1, 6, 3));
  const front = 6 * 2.8 - 0.94 * 2.1 - 1.6 * 1.2;
  near(volume, front * 0.15);
  near(surface, 2 * front + 0.15 * (2 * (6 + 2.8) + 2 * 2.1 + 2 * (1.6 + 1.2)));
  const trim = skirting(walls, [[0, 0, 6, 3]], cuts, 1);
  near(area(trim), (6 - 0.94) * 0.013);
  assert.deepEqual(trim, [
    [0, 0.15, 1, 0.013],
    [1.94, 0.15, 4.06, 0.013],
  ]);
});

test("Garden House dimensions and pre-cut door jambs survive a 16 ha expansion", () => {
  const plan = furnished(example());
  const [wide] = expandLot([{ plan }], 12, 400, 400);
  const a = structure(plan, 12, 3.05),
    b = structure(wide.plan, 400, 3.05);
  for (const model of [a, b]) {
    assert.equal(model.warnings.size, 0);
    near(model.site[2] * model.unit, 12);
    near(model.site[3] * model.unit, 9);
    near(area(model.floor) * model.unit ** 2, 108);
    assert.equal(model.cuts.length, 11);
    near(model.cuts[0].rect[2] * model.unit, 0.18);
    near(model.cuts[1].rect[3] * model.unit, 0.21);
  }
  a.cuts.forEach((c, i) =>
    c.rect.forEach((v, k) => {
      const delta = k === 0 ? 194 : k === 1 ? 195.5 : 0;
      near(b.cuts[i].rect[k] * b.unit - delta, v * a.unit);
    }),
  );
});

test("a measured opening stays exact below the lot grid resolution", () => {
  const plan = drawArea(
    emptyPlan({ w: 100, h: 100 }),
    20,
    [10, 10, 70, 60],
    "Room",
    0.5,
  );
  const window = snap(
    plan,
    { ...item("Window", 32, 10), head: 2.3, sill: 0.75 },
    0.2,
  );
  near(window.y, 10.25);
  const model = structure({ ...plan, items: [window] }, 20, 2.8);
  const cut = model.cuts[0];
  near(cut.rect[2] * 0.2, 1.65);
  near(cut.rect[3] * 0.2, 0.1);
  near(cut.sill, 0.75);
  near(cut.head, 2.3);
  assert.deepEqual(openingHeights(item("Door", 0, 0), 2.8), {
    sill: 0,
    head: 2.1,
  });
  assert.deepEqual(openingHeights(window, 2), { sill: 0.75, head: 2 });
  const duplicate = structure({ ...plan, items: [window, window] }, 20, 2.8);
  assert.equal(duplicate.cuts.length, 1);
  assert.match([...duplicate.warnings].join(" "), /Overlapping/);
});

test("only the upper slab gets an automatic stairwell, keeping its roof intact", () => {
  const plan = drawArea(
    emptyPlan({ w: 100, h: 100 }),
    10,
    [0, 0, 100, 100],
    "Room",
    1.5,
  );
  const below = { ...plan, items: [item("Stairs", 50, 50)] };
  const upper = structure(plan, 10, 2.8, below);
  near(area(upper.support) * 0.01, 100);
  near(area(upper.floor) * 0.01, 95.2);
  assert.equal(upper.warnings.size, 0);
  assert.equal(upper.mask[5050], 0);
  assert.equal(structure(below, 10, 2.8).mask[5050], 1);
  assert.deepEqual(region(upper.floor, upper.support), []);
  const conflict = structure(plan, 10, 2.8, {
    ...plan,
    items: [item("Stairs", 50, 24)],
  });
  assert.match([...conflict.warnings].join(" "), /stairwell/);
});
