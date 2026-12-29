import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bakeLighting,
  daylight,
  defaultLighting,
  fixtures,
} from "./lighting.ts";
import { expandLot } from "./levels.ts";
import { furnished, item } from "./objects.ts";
import { example } from "./plan.ts";
import { structure } from "./structure.ts";

const at = (time, settings) =>
  daylight({ ...defaultLighting, time, ...settings });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

test("sun rises and sets on opposite sides, and rotation preserves elevation", () => {
  const morning = at(8),
    noon = at(12),
    evening = at(17);
  assert.ok(morning.direction[0] > 0 && evening.direction[0] < 0);
  assert.ok(noon.direction[1] > morning.direction[1]);
  assert.ok(evening.golden > morning.golden);
  for (let hour = 0; hour < 24; hour += 0.25) {
    const [x, y, z] = at(hour).direction;
    const rotated = at(hour, { rotation: 90 }).direction;
    near(Math.hypot(x, y, z), 1);
    near(rotated[0], z);
    near(rotated[1], y);
    near(rotated[2], -x);
    if (y < 0) assert.equal(at(hour).direct, 0);
  }
});

test("lamp overrides and photographic exposure are independent of daylight", () => {
  assert.equal(at(12).lampPower, 0);
  assert.ok(at(17).lampPower > 0 && at(17).lampPower < 1);
  assert.equal(at(20).lampPower, 1);
  assert.equal(at(12, { lamps: "on" }).lampPower, 1);
  assert.equal(at(20, { lamps: "off" }).lampPower, 0);
  assert.equal(at(12, { exposure: 1 }).exposure, 2);
  assert.equal(at(20, { exposure: -1 }).exposure, 0.5);
});

test("pendants follow the rotated, scaled island and respect low ceilings", () => {
  const island = { ...item("Island", 50, 40, 1, 1.2), span: [2.5, 1] };
  const lights = fixtures([island], 0.1, 3);
  assert.equal(lights.length, 2);
  near(lights[0].x, 5);
  near(lights[0].z, 4 - 3 * 0.26);
  near(lights[1].z, 4 + 3 * 0.26);
  assert.equal(fixtures([island], 0.1, 2.1).length, 0);
});

test("only outside windows admit sky and a thin partition blocks both fields", () => {
  const layout = {
    site: [0, 0, 6, 4],
    unit: 1,
    floor: [[0, 0, 6, 4]],
    walls: [
      [0, 0, 0.18, 4],
      [2.7, 0, 0.06, 4],
    ],
    cuts: [
      {
        item: item("Window", 0.09, 2, 1),
        rect: [0, 1.25, 0.18, 1.5],
        head: 2.1,
        sill: 0.9,
      },
    ],
  };
  const plan = { items: [item("Floor lamp", 1.5, 2)] };
  const field = bakeLighting(layout, plan, 3);
  const sample = (channel, x) =>
    channel[
      (2 * field.scale + 1) * field.cols + Math.floor(x * field.scale) + 1
    ];
  assert.ok(sample(field.sky, 0.5) > sample(field.sky, 2));
  assert.ok(sample(field.warm, 1.5) > 0);
  assert.equal(sample(field.sky, 3), 0);
  assert.equal(sample(field.warm, 3), 0);
  layout.cuts[0].rect = [2.7, 1.25, 0.06, 1.5];
  assert.ok(!bakeLighting(layout, plan, 3).sky.some(Boolean));
});

test("expanding the Garden House lot preserves sky and lamp placement", () => {
  const plan = furnished(example());
  const [wide] = expandLot([{ plan }], 12, 400, 400);
  const original = bakeLighting(structure(plan, 12, 3.05), plan, 3.05);
  const expanded = bakeLighting(
    structure(wide.plan, 400, 3.05),
    wide.plan,
    3.05,
  );
  assert.ok(original.sky.some(Boolean) && original.warm.some(Boolean));
  for (const channel of ["sky", "warm"]) {
    assert.equal(original[channel].length, expanded[channel].length);
    assert.ok(
      original[channel].every(
        (v, i) => Math.abs(v - expanded[channel][i]) < 1e-5,
      ),
    );
  }
});
