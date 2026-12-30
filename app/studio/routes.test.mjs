import { test } from "node:test";
import assert from "node:assert/strict";
import {
  copyStorey,
  drawArea,
  emptyPlan,
  focus,
  servedLevels,
} from "./levels.ts";
import { connections, dimensions, item, parts } from "./objects.ts";
import { region } from "./architecture.ts";
import { faceConnection, floorRoutes } from "./routes.ts";
import { loftHouse } from "./loft.ts";
import { buildGuard, buildLadder, landing, stairVoid } from "./stairs.ts";
import { structure } from "./structure.ts";
import { canStand, nearbyRoute, walkSpace } from "./walk.ts";
import { detectRooms, overlap } from "./rooms.ts";

function level(...items) {
  const plan = drawArea(
    emptyPlan({ w: 120, h: 120 }),
    12,
    [0, 0, 120, 120],
    "Room",
    1.5,
  );
  return { plan: { ...plan, items }, height: 2.8 };
}
function building(list, active = 0) {
  return { ...focus(list, active), width: 12 };
}

test("Loft House lets a plan tap face every working connection from each storey", () => {
  const project = loftHouse();
  const stack = servedLevels(project);
  const raw = [project, ...project.others];
  for (const [i, level] of stack.entries()) {
    const layout = structure(
      level.plan,
      project.width,
      level.height,
      stack[i - 1]?.plan,
    );
    assert.deepEqual([...layout.warnings], []);
    const space = walkSpace(layout, level.plan, level.height);
    const routes = floorRoutes(
      { ...focus(raw, i), width: project.width },
      layout.blocked,
    );
    assert.equal(routes.length, i === 1 ? 3 : 2);
    for (const route of routes) {
      assert.ok(route.stops.every((s) => !s.blocked));
      const [x, y, w, d] = route.footprint;
      const point = faceConnection(routes, { x: x + w / 2, y: y + d / 2 });
      assert.ok(point);
      const eye = { x: (point.x - 250) * 0.02, z: (point.y - 225) * 0.02 };
      assert.ok(canStand(space, [], eye.x, eye.z));
      assert.equal(nearbyRoute(space, [], routes, eye, point.heading), route);
    }
  }
});

test("all rotations link unobstructed landings in both directions with matching upper voids", () => {
  for (const kind of connections)
    for (let turn = 0; turn < 4; turn++) {
      const o = item(kind, 60, 60, turn);
      const list = [level(o), level()];
      const levels = servedLevels(building(list));
      const upper = structure(levels[1].plan, 12, 2.8, levels[0].plan);
      const hole = stairVoid(o, 0.1);
      assert.equal(upper.mask[60 * 120 + 60], 0);
      const area = upper.floor.reduce((a, r) => a + r[2] * r[3], 0);
      const shaftFraction = kind === "Elevator" ? 0.97 : 1;
      assert.ok(
        Math.abs(area + hole[2] * hole[3] * shaftFraction - 14400) < 1e-5,
      );
      const routes = list.map((_, i) => floorRoutes(building(list, i))[0]);
      for (const [i, route] of routes.entries()) {
        assert.equal(route.kind, kind);
        const [stop] = route.stops;
        assert.equal(stop.floor, 1 - i);
        assert.equal(stop.blocked, false);
        const [x, y, w, d] = landing(o, 0.1, i === 0);
        assert.ok(
          Math.abs(stop.x - x - w / 2) < 1e-6 &&
            Math.abs(stop.y - y - d / 2) < 1e-6,
        );
        const plan = levels[stop.floor].plan;
        const layout = structure(plan, 12, 2.8, levels[stop.floor - 1]?.plan);
        const space = walkSpace(layout, plan, 2.8);
        const eye = { x: (stop.x - 60) * 0.1, z: (stop.y - 60) * 0.1 };
        assert.ok(canStand(space, [], eye.x, eye.z));
        const returnRoute = routes[stop.floor];
        assert.equal(
          nearbyRoute(space, [], [returnRoute], eye, stop.heading + Math.PI),
          returnRoute,
        );
      }
    }
});

test("upper floors reach the recessed elevator face at every rotation and size", () => {
  const [, , , center, , , depth] = parts("Elevator", 2.8)[0];
  for (const turn of [0, 1, 2, 3]) {
    const lift = { ...item("Elevator", 57.5, 62.25, turn), span: [2.12, 2.47] };
    const stack = servedLevels(building([level(lift), level(), level()]));
    const [x, y, w, d] = stairVoid(lift, 0.1);
    const inset = ((0.5 - center - depth / 2) * dimensions(lift)[1]) / 0.1;
    const threshold = [
      [x, y + d - inset, w, inset],
      [x, y, inset, d],
      [x, y, w, inset],
      [x + w - inset, y, inset, d],
    ][turn];
    for (const i of [1, 2]) {
      const upper = structure(stack[i].plan, 12, 2.8, stack[i - 1].plan);
      assert.deepEqual(
        region([threshold], upper.floor),
        [],
        "exposed gap on turn " + turn,
      );
      assert.deepEqual(
        region([[x, y, w, d]], upper.floor),
        region([[x, y, w, d]], [threshold]),
      );
    }
  }
});

test("lift has one owner, follows edits and serves each storey above the start", () => {
  const lift = item("Elevator", 60, 60);
  const floors = [level(), level(lift), level(), level()];
  assert.equal(floorRoutes(building(floors)).length, 0);
  for (const i of [1, 2, 3]) {
    const project = building(floors, i);
    const [route] = floorRoutes(project);
    assert.deepEqual(
      route.stops.map((s) => s.floor),
      [1, 2, 3].filter((n) => n !== i),
    );
    assert.ok(route.stops.every((s) => !s.blocked));
    assert.deepEqual(
      servedLevels(project).map((x) => x.plan.items.length),
      [0, 1, 1, 1],
    );
  }
  assert.deepEqual(
    floors.map((x) => x.plan.items.length),
    [0, 1, 0, 0],
  );
  floors[1] = level({ ...lift, x: 42 });
  assert.equal(floorRoutes(building(floors, 3))[0].stops[0].x, 42);
  floors[1] = level();
  assert.deepEqual(floorRoutes(building(floors, 3)), []);
});

test("Walk skips disconnected flights and prevents arrival in furniture, walls, voids and empty storeys", () => {
  for (const kind of connections) {
    const o = item(kind, 60, 60);
    assert.deepEqual(floorRoutes(building([level(o)])), []);
    const [x, y, w, d] = landing(o, 0.1, true);
    const obstructed = level(item("Chair", x + w / 2, y + d / 2));
    const hole = level();
    hole.plan = drawArea(hole.plan, 12, [x, y, w, d], "Void", 1.5);
    for (const upper of [
      obstructed,
      hole,
      level(item("Column", 60, 60)),
      { plan: emptyPlan(hole.plan), height: 3 },
    ]) {
      assert.equal(
        floorRoutes(building([level(o), upper]))[0].stops[0].blocked,
        true,
      );
    }
    const edge = level(item(kind, 60, 2));
    assert.equal(
      floorRoutes(building([edge, level()]))[0].stops[0].blocked,
      true,
    );
  }
  const stairs = item("Stairs", 60, 60);
  const routes = floorRoutes(building([level(stairs), level()]));
  const eye = { x: 0, z: 3.5 };
  assert.equal(
    nearbyRoute({ blocks: [[-1, 3, 2, 0.06]] }, [], routes, eye, 0),
    undefined,
  );
  assert.equal(
    nearbyRoute({ blocks: [] }, [], routes, eye, Math.PI),
    undefined,
  );
});

test("new storeys keep the shell, avoid repeating connectors, and reserve landings for furnishing", () => {
  const items = [
    item("Window", 30, 0.75),
    item("Chair", 80, 30),
    item("Stairs", 24, 60),
    item("Ladder", 60, 60),
    item("Elevator", 96, 60),
  ];
  const base = level(...items);
  const shell = copyStorey(base.plan, true);
  assert.deepEqual(shell.items, [items[0]]);
  assert.deepEqual(copyStorey(base.plan, false).items, items.slice(0, 2));
  assert.deepEqual(shell.pixels, base.plan.pixels);
  for (const top of [true, false]) {
    const { rooms } = detectRooms(
      top ? shell : base.plan,
      12,
      2.8,
      top ? base.plan : undefined,
    );
    for (const o of items.slice(2)) {
      const r = landing({ ...o, x: o.x * 0.1, y: o.y * 0.1 }, 1, top);
      assert.ok(
        rooms.some((room) => room.doors.some((d) => overlap(d, r) > 0.7)),
      );
    }
  }
});

test("ladder and guard geometry respect the rotated footprint and storey height", () => {
  for (const turn of [0, 1, 2, 3]) {
    const ladder = item("Ladder", 0, 0, turn, 1.2);
    const [a, b] = dimensions(ladder);
    const [width, depth] = turn % 2 ? [b, a] : [a, b];
    const blocks = [];
    const batch = { block: (_color, ...args) => blocks.push(args) };
    buildLadder(batch, ladder, 0, 0, 3.23);
    assert.equal(Math.max(...blocks.map(([, y, , , h]) => y + h)), 3.23);
    buildGuard(batch, ladder, 0, 0);
    for (const [x, y, z, w, h, d] of blocks) {
      assert.ok(w > 0 && d > 0 && h > 0 && y >= 0);
      assert.ok(Math.abs(x) + w / 2 <= width / 2 + 1e-6);
      assert.ok(Math.abs(z) + d / 2 <= depth / 2 + 1e-6);
    }
  }
});
