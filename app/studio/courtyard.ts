import { expandLot, type Level } from "./levels.ts";
import { item, type Kind, type Item } from "./objects.ts";
import { paintYard, type Ground } from "./yard.ts";

// A second, editable version of Garden House. Coordinates below are metres
// from the north-west corner. The original house occupies (6,5) to (18,14).
export function courtyard(base: Level & { width: number }) {
  const width = 24;
  let { plan } = expandLot([base], base.width, width, 19)[0];
  const grid = plan.w / width;
  function paint(kind: Ground, x: number, z: number, w: number, d: number) {
    plan = paintYard(plan, kind, [x * grid, z * grid, w * grid, d * grid]);
  }
  paint("Driveway", 1, 10.6, 3.8, 8.4);
  paint("Path", 4.8, 15.8, 14, 1.1);
  paint("Path", 13.6, 14, 1.65, 5);
  paint("Patio", 18.55, 14.35, 4.9, 4.1);
  paint("Deck", 18.55, 5, 4.9, 9.35);
  paint("Flower bed", 6.15, 14.25, 6.15, 0.9);
  paint("Flower bed", 16.25, 14.25, 1.75, 0.9);
  paint("Flower bed", 19, 4, 4.3, 0.75);
  paint("Flower bed", 3.5, 1, 12.7, 0.8);
  paint("Flower bed", 5.6, 17.85, 6.6, 0.75);
  paint("Flower bed", 16.15, 17.85, 2.1, 0.75);
  const items: Item[] = [];
  function place(
    kind: Kind,
    x: number,
    z: number,
    turn = 0,
    scale = 1,
    span?: [number, number],
  ) {
    items.push({
      ...item(kind, x * grid, z * grid, turn, scale),
      outdoor: true,
      span,
    });
  }
  place("Pool", 21.6, 8.7, 0, 1, [2.85, 6.55]);
  place("Sun lounger", 19.33, 7.6);
  place("Chaise lounge", 19.33, 10.2);
  place("In-pool lounger", 21.1, 6.85);
  place("Poolside daybed", 21.6, 13.16, 2);
  place("Planter", 19.33, 5.62, 0, 0.92);
  place("Pergola", 21, 16.35, 0, 1.15);
  place("Patio table", 21, 16.35);
  place("Chair", 21, 15.42);
  place("Chair", 21, 17.28, 2);
  place("Chair", 20.07, 16.35, 3);
  place("Chair", 21.93, 16.35, 1);
  place("Car", 2.9, 13.55);
  place("Bench", 10.5, 2.65);
  place("Tree", 2.5, 3, 0, 1.5);
  place("Tree", 17.95, 2.25, 0, 1.25);
  place("Tree", 2.15, 8, 0, 1.28);
  place("Tree", 7.4, 3.25);
  place("Tree", 21.95, 2, 0, 1.12);
  place("Hedge", 0.48, 10.1, 1, 1, [16.7, 0.62]);
  place("Hedge", 11, 0.46, 0, 1, [20.5, 0.6]);
  place("Fence", 23.8, 9.5, 1, 1, [18.6, 0.12]);
  for (const x of [13.15, 15.7]) place("Path light", x, 18.1);
  for (const x of [5.6, 9.7, 12.6, 16.25, 18.1]) place("Path light", x, 15.5);
  return {
    title: "Courtyard House",
    width,
    plan: { ...plan, items: [...(plan.items ?? []), ...items] },
  };
}
