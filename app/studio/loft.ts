import { floors, walls } from "./floors.ts";
import { editWalls, emptyPlan, focus } from "./levels.ts";
import { item, type Item, type Kind } from "./objects.ts";
import type { Rect } from "./plan";

// The sample is drawn in metres on a 2 cm grid. All objects remain editable.
export function loftHouse() {
  const at = (kind: Kind, x: number, y: number, turn = 0, scale = 1) =>
    item(kind, x * 50, y * 50, turn, scale);
  function storey(finish: string, items: Item[], partitions: Rect[] = []) {
    const outlines: Rect[] = [
      [0, 0, 10, 0.18],
      [0, 8.82, 10, 0.18],
      [0, 0.18, 0.18, 8.64],
      [9.82, 0.18, 0.18, 8.64],
      ...partitions,
    ];
    const plan = editWalls(
      emptyPlan({ w: 500, h: 450 }),
      outlines.map(([x, y, w, d]) => [x * 50, y * 50, w * 50, d * 50]),
    );
    return {
      finish,
      height: 2.8,
      wall: walls.Chalk,
      plan: {
        ...plan,
        items: [
          at("Window", 0.09, 4.5, 1),
          at("Window", 1.6, 8.91),
          at("Glass wall", 7.1, 8.91),
          at("Glass wall", 9.91, 6.6, 1),
          at("Window", 9.91, 2.4, 1),
          ...items,
        ],
      },
    };
  }
  const ground = storey(floors["Natural oak"], [
    at("Door", 4.1, 8.91),
    at("Stairs", 1, 4.5),
    at("Elevator", 3, 1.2),
    at("High window", 6.9, 0.09),
    at("Fridge", 4.85, 0.59),
    at("Counter", 6.17, 0.53),
    at("Sink", 7.53, 0.53),
    at("Stove", 8.35, 0.53),
    at("Dining table", 7.1, 2.75),
    at("Chair", 6.6, 1.94, 2),
    at("Chair", 7.6, 1.94, 2),
    at("Chair", 6.6, 3.56),
    at("Chair", 7.6, 3.56),
    at("Rug", 7.3, 6.35),
    at("Sofa", 7.3, 5),
    at("Coffee table", 7.3, 6.4),
    at("Armchair", 5.55, 6.65, 3),
    at("Floor lamp", 8.85, 5),
    at("Plant", 9.2, 8.18, 0, 1.4),
    at("Plant", 0.75, 0.72),
  ]);
  const bedroom = storey(
    floors.Walnut,
    [
      at("Ladder", 2.9, 4.55),
      at("Door", 4.85, 4.7, 1),
      at("Door", 6, 3.4),
      at("High window", 6.8, 0.09),
      at("Bath", 6.35, 0.68),
      at("Shower", 9.15, 0.82),
      at("Toilet", 9.2, 2.77, 2),
      at("Vanity", 7.72, 2.95, 2),
      at("Rug", 7.9, 5.95),
      at("Bed", 7.9, 4.6),
      at("Nightstand", 6.69, 3.84),
      at("Nightstand", 9.11, 3.84),
      at("Wardrobe", 5.3, 7.15, 1),
      at("Plant", 9.3, 8.2),
      at("Armchair", 2.5, 7.55, 3),
      at("Floor lamp", 1.82, 7.82),
    ],
    [
      [4.78, 0.18, 0.14, 8.64],
      [4.92, 3.33, 4.9, 0.14],
    ],
  );
  const loft = storey(floors["Woven carpet"], [
    at("Window", 6.8, 0.09),
    at("Desk", 6.8, 0.72),
    at("Office chair", 6.8, 1.65),
    at("Bookshelf", 9.5, 3.95, 1),
    at("Plant", 9, 0.78),
    at("Sofa", 7.1, 7.36, 2),
    at("Coffee table", 7.1, 5.98),
    at("Armchair", 5.4, 5.57, 3),
    at("Floor lamp", 5.5, 7.4),
    at("Plant", 0.85, 8.2, 0, 1.4),
  ]);
  return {
    title: "Loft House",
    width: 10,
    roof: "Flat" as const,
    ...focus([ground, bedroom, loft], 0),
  };
}
