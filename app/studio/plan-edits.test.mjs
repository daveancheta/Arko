import { test } from "node:test";
import assert from "node:assert/strict";
import { courtyard } from "./courtyard.ts";
import { example } from "./plan.ts";
import { furnished } from "./objects.ts";
import { detectRooms } from "./rooms.ts";
import { measureLevel } from "./structure.ts";
import { propose, describeFloor } from "./plan-edits.ts";

const home = () => ({
  ...courtyard({ plan: furnished(example()), width: 12, height: 3.05 }),
  height: 3.05,
  multiple: false,
});
const rooms = (plan) => detectRooms(plan, 24, 3.05).rooms;

test("a generated plan preserves the yard and has supported openings", () => {
  const input = home(),
    original = structuredClone(input.plan);
  const { plan } = propose(input, [
    { action: "layout", bedrooms: 3, bathrooms: 2 },
  ]);
  assert.deepEqual(input.plan, original);
  assert.deepEqual(plan.yard, original.yard);
  assert.deepEqual(
    plan.items.filter((o) => o.outdoor),
    original.items.filter((o) => o.outdoor),
  );
  const model = measureLevel(plan, 24, 3.05);
  assert.ok(model.closed);
  assert.equal(model.warnings.size, 0);
  assert.equal(model.cuts.filter((c) => c.item.kind === "Door").length, 6);
  const list = rooms(plan);
  assert.equal(list.filter((r) => r.purpose === "Bedroom").length, 3);
  assert.equal(list.filter((r) => r.purpose === "Bathroom").length, 2);
  assert.throws(
    () =>
      propose(
        { ...input, plan },
        [{ action: "add", kind: "Plant" }],
        "Add a plant to the bedroom",
      ),
    /Several rooms/,
  );
});

test("room conversion only changes furniture in the named room", () => {
  const input = home();
  const { plan } = propose(
    input,
    [{ action: "convert", room: 2, purpose: "Office" }],
    "Turn room 1 into an office",
  );
  assert.equal(plan.pixels, input.plan.pixels);
  assert.equal(rooms(plan)[0].purpose, "Office");
  assert.deepEqual(
    rooms(plan)
      .slice(1)
      .map((r) => r.existing),
    rooms(input.plan)
      .slice(1)
      .map((r) => r.existing),
  );
  assert.equal(JSON.parse(describeFloor(input)).rooms[0].use, "Bedroom");
});

test("additions respect names and leave existing objects untouched", () => {
  const input = home();
  const { plan } = propose(
    input,
    [{ action: "add", kind: "Plant", count: 2 }],
    "Add two plants to the bedroom",
  );
  assert.deepEqual(plan.items.slice(0, -2), input.plan.items);
  assert.equal(
    rooms(plan)[0].existing.length,
    rooms(input.plan)[0].existing.length + 2,
  );
  assert.throws(
    () =>
      propose(input, [
        { action: "move", kind: "Sofa", direction: "left", metres: 29 },
      ]),
    /clear space/,
  );
});

test("bad or unsupported edits do not partially commit a proposal", () => {
  const input = home(),
    original = structuredClone(input.plan);
  assert.throws(() =>
    propose(input, [
      { action: "remove", kind: "Car" },
      { action: "add", kind: "Door" },
    ]),
  );
  assert.throws(() =>
    propose(input, [{ action: "add", kind: "Plant", count: 1000 }]),
  );
  assert.throws(() =>
    propose({ ...input, multiple: true }, [{ action: "layout", bedrooms: 2 }]),
  );
  assert.deepEqual(input.plan, original);
});
