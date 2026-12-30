import { test } from "node:test";
import assert from "node:assert/strict";
import { example } from "./plan.ts";
import { furnished, item } from "./objects.ts";
import { drawArea, editWalls, emptyPlan, expandLot } from "./levels.ts";
import { structure } from "./structure.ts";
import {
  canStand,
  doorAngle,
  eyeHeight,
  hingedDoor,
  nearbyDoor,
  safeStart,
  slide,
  stride,
  swingDoor,
  walkSpace,
} from "./walk.ts";

const room = { blocks: [], bounds: [-5, -5, 10, 10] };
function near(a, b) {
  assert.ok(Math.abs(a - b) < 1e-6, a + " differs from " + b);
}
function garden() {
  const plan = furnished(example()),
    layout = structure(plan, 12, 3.05);
  const doors = layout.cuts
    .filter((c) => c.item.kind === "Door")
    .map(({ item, rect, head }) => {
      const [x, z, w, d] = rect.map((n) => n * layout.unit);
      return hingedDoor(
        item,
        x + w / 2 - 6,
        z + d / 2 - 4.5,
        item.turn % 2 ? d : w,
        item.turn % 2 ? w : d,
        head,
      );
    });
  return {
    doors,
    space: walkSpace(layout, plan, 3.05, [0.86, 4.5, 3.14, 1.59]),
  };
}

test("walks at eye height and accelerates and coasts independently of frame rate", () => {
  near(eyeHeight(3), 1.6);
  assert.ok(eyeHeight(1.45) < 1.45);
  function walk(fps, input) {
    const velocity = { x: 0, z: 0 },
      held = new Set(input);
    let x = 0,
      z = 0;
    for (let i = 0; i < fps; i++) {
      const delta = stride(velocity, held, 0, 1 / fps);
      if (i === 0) assert.ok(Math.hypot(velocity.x, velocity.z) < 1);
      x += delta.x;
      z += delta.z;
    }
    near(Math.hypot(velocity.x, velocity.z), 1.48 * (1 - Math.exp(-1 / 0.105)));
    const coast = stride(velocity, new Set(), 0, 0.05);
    assert.ok(Math.hypot(coast.x, coast.z) > 0);
    for (let i = 0; i < fps; i++) stride(velocity, new Set(), 0, 1 / fps);
    assert.deepEqual(velocity, { x: 0, z: 0 });
    return Math.hypot(x, z);
  }
  const distance = walk(60, ["forward"]);
  near(distance, walk(24, ["forward", "left"]));
  near(distance, walk(120, ["right"]));
  near(
    0,
    Math.abs(stride({ x: 0, z: 0 }, new Set(["back", "forward"]), 0, 1).z),
  );
});

test("closed Garden House doors block walking and open onto the next room or porch", () => {
  const { space, doors } = garden();
  const routes = [
    [{ x: -3.06, z: -1.32 }, -Math.PI / 2],
    [{ x: -2.91, z: 1.71 }, -Math.PI / 2],
    [{ x: 2.43, z: 2.67 }, -Math.PI],
  ];
  for (const [start, heading] of routes) {
    const door = nearbyDoor(space, doors, start, heading);
    assert.ok(door);
    const axis = heading === -Math.PI ? "z" : "x";
    const delta = axis === "z" ? [0, 3] : [3, 0];
    const eye = { ...start };
    slide(space, doors, eye, ...delta);
    assert.ok(eye[axis] < door[axis]);
    door.open = true;
    assert.ok(swingDoor(door, start, 1));
    near(door.progress, 1);
    slide(space, doors, eye, ...delta);
    assert.ok(eye[axis] > door[axis] + 0.55);
    assert.ok(canStand(space, doors, eye.x, eye.z));
  }
});

test("a moving leaf pauses for the walker and can reverse mid-swing", () => {
  const door = hingedDoor(item("Door", 0, 0), 0, 0, 0.94, 0.15, 2.1);
  const eye = { x: 0, z: -0.57 };
  door.open = true;
  swingDoor(door, eye, 1);
  assert.ok(door.paused && door.progress > 0 && door.progress < 1);
  assert.ok(canStand(room, [door], eye.x, eye.z));
  eye.z = -1.4;
  swingDoor(door, eye, 0.1);
  assert.equal(door.paused, false);
  door.open = false;
  swingDoor(door, eye, 1);
  near(door.progress, 0);
  assert.equal(canStand(room, [door], 0, 0), false);
  door.open = true;
  swingDoor(door, eye, 1);
  assert.equal(canStand(room, [door], 0, 0), true);
  assert.equal(canStand(room, [door], -0.42, -0.6), false);
  door.open = false;
  swingDoor(door, { x: 0, z: -0.57 }, 1);
  assert.ok(door.paused);
});

test("imported hinge and swing signs rotate with the wall, with no interaction through walls", () => {
  const o = { ...item("Door", 0, 0, 1), hinge: 1, swing: 90 };
  const door = hingedDoor(o, 0, 0, 1, 0.18, 2.1);
  near(doorAngle(door), -Math.PI / 2);
  near(doorAngle(door, 1), -Math.PI);
  assert.ok(door.pivotZ > 0);
  const eye = { x: -1.3, z: 0 };
  assert.equal(nearbyDoor(room, [door], eye, -Math.PI / 2), door);
  assert.equal(nearbyDoor(room, [door], eye, Math.PI / 2), undefined);
  assert.equal(
    nearbyDoor(room, [door], { x: -4, z: 0 }, -Math.PI / 2),
    undefined,
  );
  assert.equal(
    nearbyDoor(
      { ...room, blocks: [[-1, -1, 0.1, 2]] },
      [door],
      eye,
      -Math.PI / 2,
    ),
    undefined,
  );
});

test("slides along a 6 cm wall without tunnelling on a 16 hectare lot", () => {
  let plan = drawArea(
    emptyPlan({ w: 400, h: 400 }),
    8,
    [0, 0, 400, 400],
    "Room",
    7.5,
  );
  plan = editWalls(plan, [[198.5, 0, 3, 400]]);
  const [expanded] = expandLot([{ plan, height: 3 }], 8, 400, 400);
  const layout = structure(expanded.plan, 400, 3);
  const space = walkSpace(layout, expanded.plan, 3);
  const eye = { x: -2, z: -2 };
  slide(space, [], eye, 4, 3);
  assert.ok(eye.x <= -0.249 && eye.x > -0.31);
  near(eye.z, 1);
  assert.equal(canStand(space, [], 9, 0), false);
});

test("relocation respects furniture, floor voids, glazing and closed doors", () => {
  let plan = drawArea(
    emptyPlan({ w: 400, h: 400 }),
    8,
    [0, 0, 400, 400],
    "Room",
    7.5,
  );
  plan = drawArea(plan, 8, [125, 125, 50, 50], "Void", 0);
  plan.items = [
    item("Glass wall", 200, 4),
    item("Bed", 300, 300, 1),
    item("Rug", 250, 200),
    item("Beam", 250, 200),
  ];
  const space = walkSpace(structure(plan, 8, 3), plan, 3);
  assert.ok(canStand(space, [], 1, 0));
  const door = hingedDoor(item("Door", 0, 0), -2, 2, 0.95, 0.16, 2.1);
  for (const p of [
    { x: -1, z: -1 },
    { x: 2, z: 2 },
    { x: 0, z: -3.9 },
    { x: -2, z: 2 },
  ]) {
    assert.ok(!canStand(space, [door], p.x, p.z));
    const safe = safeStart(space, [door], p);
    assert.ok(safe && canStand(space, [door], safe.x, safe.z));
  }
  assert.equal(
    safeStart({ ...room, blocks: [room.bounds] }, [], { x: 0, z: 0 }),
    undefined,
  );
});

test("a detached glass wall stays solid and an undersized opening does not admit the camera", () => {
  const plan = drawArea(
    emptyPlan({ w: 400, h: 400 }),
    8,
    [0, 0, 400, 400],
    "Room",
    7.5,
  );
  plan.items = [
    item("Glass wall", 200, 150),
    { ...item("Door", 200, 240), head: 1.4 },
  ];
  const space = walkSpace(structure(plan, 8, 3), plan, 3);
  assert.equal(canStand(space, [], 0, -1), false);
  assert.equal(canStand(space, [], 0, 0.8), false);
  assert.equal(canStand(space, [], 0, 0), true);
});
