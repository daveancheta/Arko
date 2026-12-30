import { test } from "node:test";
import assert from "node:assert/strict";
import { courtyard } from "./courtyard.ts";
import { example } from "./plan.ts";
import { furnished, parts } from "./objects.ts";
import { detectRooms, footprint, overlap } from "./rooms.ts";
import { measureLevel } from "./structure.ts";
import { propose, describeFloor } from "./plan-edits.ts";

const home = () => ({
  ...courtyard({ plan: furnished(example()), width: 12, height: 3.05 }),
  height: 3.05,
  multiple: false,
});
const rooms = (plan) => detectRooms(plan, 24, 3.05).rooms;

test("developer office groups the computers with paired desks and chairs even on retry", () => {
  const input = home();
  const prompt =
    "can you make the room 1 like a developer office add computer tables something like that";
  const edits = [
    { action: "convert", purpose: "Office", room: 1 },
    { action: "remove", kind: "Bed", room: 1 },
    { action: "add", kind: "Desk", count: 2 },
    { action: "add", kind: "Computer", count: 2 },
  ];
  const { plan } = propose(input, edits, prompt);
  const [office, ...others] = rooms(plan);
  assert.deepEqual(others, rooms(input.plan).slice(1));
  assert.equal(office.purpose, "Office");
  assert.ok(
    !office.existing.some((o) => o.kind === "Bed" || o.kind === "Computer"),
  );
  assert.equal(
    office.existing.filter((o) => o.kind === "Office chair").length,
    2,
  );
  const desks = office.existing.filter(
    (o) => o.kind === "Desk" && o.workstation,
  );
  assert.equal(desks.length, 2);
  for (const desk of desks) {
    assert.ok(
      parts(desk.kind, 3.05, desk.workstation).some(([, , y]) => y > 0.9),
    );
    assert.ok(!office.doors.some((d) => overlap(d, footprint(desk))));
  }
  const retry = propose(
    { ...input, plan },
    [{ action: "remove", kind: "Bed", room: 2 }],
    prompt,
  );
  assert.deepEqual(retry.plan, plan);
});

test("conversion absorbs duplicate removals but unrelated missing objects still fail", () => {
  const input = home();
  const convert = { action: "convert", room: 1, purpose: "Office" };
  const remove = { action: "remove", room: 1, kind: "Bed" };
  assert.deepEqual(
    propose(input, [convert, remove]),
    propose(input, [convert]),
  );
  assert.throws(
    () => propose(input, [convert, { ...remove, kind: "Bath" }]),
    /Bath/,
  );
});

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
