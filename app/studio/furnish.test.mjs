import assert from "node:assert/strict";
import { test } from "node:test";
import { region } from "./architecture.ts";
import { furnishRoom } from "./furnish.ts";
import { drawArea, emptyPlan, expandLot } from "./levels.ts";
import { dimensions, furnished, item } from "./objects.ts";
import { example } from "./plan.ts";
import { detectRooms, footprint, overlap, purposes } from "./rooms.ts";

function shell(width = 6, depth = 5) {
  const plan = emptyPlan({ w: 600, h: 450 });
  return drawArea(plan, 12, [20, 20, width * 50, depth * 50], "Room", 7.5);
}
function analyse(plan, below) {
  return detectRooms(plan, 12, 2.8, below).rooms;
}
const kinds = (items) => items.map((o) => o.kind);
function checkFit(room, added) {
  const occupied = room.existing.slice();
  for (const o of added) {
    const rect = footprint(o);
    assert.deepEqual(
      region([rect], room.runs),
      [],
      o.kind + " goes off the floor",
    );
    for (const r of room.doors)
      assert.ok(overlap(rect, r) < 1e-6, o.kind + " in doorway or landing");
    for (const other of occupied) {
      if ((o.kind === "Rug") !== (other.kind === "Rug")) continue;
      assert.ok(
        overlap(rect, footprint(other)) < 1e-6,
        o.kind + " overlaps " + other.kind,
      );
    }
    occupied.push(o);
  }
}

test("Garden House preserves the reading nook and finds the passage without a door", () => {
  const plan = furnished(example());
  const snapshot = structuredClone(plan);
  const rooms = analyse(plan);
  assert.deepEqual(
    rooms.map((r) => r.purpose),
    ["Bedroom", "Kitchen & dining", "Living", "Bathroom"],
  );
  assert.equal(rooms[1].doors.length, 3);
  assert.equal(rooms[2].doors.length, 2);
  const additions = rooms.flatMap((r) => furnishRoom(r));
  assert.deepEqual(kinds(additions), ["Rug"]);
  assert.deepEqual(plan, snapshot);
  checkFit(rooms[3], additions);
  const [larger] = expandLot([{ plan, height: 3.05 }], 12, 100, 100);
  const expanded = detectRooms(larger.plan, 100, 3.05).rooms;
  assert.deepEqual(
    expanded.map((r) => r.purpose),
    rooms.map((r) => r.purpose),
  );
  assert.deepEqual(
    expanded.flatMap((r) => furnishRoom(r)).map(dimensions),
    additions.map(dimensions),
  );
});

test("ignores outdoor slabs, unclosed sketches and narrow circulation spaces", () => {
  const blank = emptyPlan({ w: 600, h: 450 });
  assert.deepEqual(analyse(blank), []);
  assert.deepEqual(
    analyse(drawArea(blank, 12, [30, 30, 250, 300], "Floor", 0)),
    [],
  );
  const hall = analyse(shell(6, 1.6))[0];
  assert.equal(hall.purpose, "Hallway");
  assert.deepEqual(furnishRoom(hall), []);
});

test("uses surveyed labels, then fixtures and privacy glazing, with an editable choice", () => {
  const plan = shell(4, 3);
  plan.items = [item("High window", 130, 23.75)];
  assert.equal(analyse(plan)[0].purpose, "Bathroom");
  plan.items.push(item("Bed", 120, 84));
  assert.equal(analyse(plan)[0].purpose, "Bedroom");
  plan.survey = { rooms: [{ center: [130, 100], name: "Office" }] };
  const [room] = analyse(plan);
  assert.equal(room.purpose, "Office");
  assert.deepEqual(furnishRoom(room, "Keep as is"), []);
  assert.equal(
    furnishRoom(room, "Bedroom").some((o) => o.kind === "Bed"),
    false,
  );
});

test("all room sets respect measured walls, voids, door swings, and existing objects", () => {
  const plan = drawArea(shell(7, 6), 12, [20, 20, 70, 100], "Void", 0);
  plan.items = [
    item("Door", 23.75, 145, 1),
    item("Door", 170, 316.25),
    item("Column", 260, 180),
    item("Glass wall", 366.25, 140, 1),
  ];
  const [room] = analyse(plan);
  assert.ok(room.runs.length > 1);
  assert.equal(room.doors.length, 2);
  for (const purpose of purposes) {
    const additions = furnishRoom(room, purpose);
    if (!["Hallway", "Keep as is"].includes(purpose))
      assert.ok(additions.length, purpose);
    checkFit(room, additions);
    for (const o of additions)
      assert.equal(overlap(footprint(o), room.windows[0].rect), 0);
    assert.deepEqual(
      furnishRoom(
        { ...room, existing: [...room.existing, ...additions] },
        purpose,
      ),
      [],
      purpose + " duplicates furniture",
    );
  }
});

test("keeps the only path between opposite entrances open", () => {
  const plan = shell(5, 2.7);
  plan.items = [item("Door", 23.75, 87.5, 1), item("Door", 266.25, 87.5, 1)];
  const [room] = analyse(plan);
  // A sofa fits between the door buffers. A coffee table there would
  // eliminate the 76 cm route across the room.
  const additions = furnishRoom(room, "Living");
  checkFit(room, additions);
  assert.ok(kinds(additions).includes("Sofa"));
  assert.ok(!kinds(additions).includes("Coffee table"));
});

test("keeps the upper and lower landings clear of new furniture", () => {
  const lower = shell(7, 8),
    upper = shell(7, 8);
  lower.items = [item("Stairs", 150, 220)];
  for (const [plan, below, landingY] of [
    [lower, undefined, 6.8],
    [upper, lower, 1],
  ]) {
    const [room] = analyse(plan, below);
    assert.equal(room.doors.length, 1);
    assert.ok(Math.abs(room.doors[0][1] - landingY) < 1e-6);
    const added = furnishRoom(room, "Bedroom");
    assert.ok(kinds(added).includes("Bed"));
    checkFit(room, added);
    for (const o of added)
      assert.ok(overlap(footprint(o), [2.5, 2, 1, 4.8]) < 1e-6);
  }
});

test("uses realistic coordinated groups, including for an existing table", () => {
  const [room] = analyse(shell(7, 5));
  const kitchen = furnishRoom(room, "Kitchen & dining");
  assert.deepEqual(kinds(kitchen).slice(0, 5), [
    "Fridge",
    "Counter",
    "Stove",
    "Counter",
    "Sink",
  ]);
  assert.equal(kitchen.filter((o) => o.kind === "Chair").length, 4);
  const bath = furnishRoom(room, "Bathroom");
  assert.ok(kinds(bath).includes("Vanity"));
  assert.ok(!kinds(bath).some((k) => k.toLowerCase().includes("table")));
  const bed = furnishRoom(room, "Bedroom");
  assert.deepEqual(dimensions(bed.find((o) => o.kind === "Bed")), [1.65, 2.1]);
  assert.equal(bed.filter((o) => o.kind === "Nightstand").length, 2);
  assert.ok(!kinds(bed).includes("Bench"));
  const partial = { ...room, existing: [item("Dining table", 4, 3, 1)] };
  const seats = furnishRoom(partial, "Dining");
  assert.ok(!kinds(seats).includes("Dining table"));
  assert.equal(seats.filter((o) => o.kind === "Chair").length, 4);
});
