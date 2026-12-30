import { useState, useEffect, useRef } from "react";
import { LayoutGrid, X } from "lucide-react";
import { connections, item, poolSeats, sizes, type Kind } from "./objects";
import { symbol } from "./drawing";

export const groups: Record<string, Kind[]> = {
  "Floor connections": [...connections],
  "Garage & vehicles": ["Car", "SUV", "Parking bay"],
  Architecture: [
    "Door",
    "Window",
    "High window",
    "Glass wall",
    "Timber screen",
    "Limestone panel",
    "Column",
    "Round column",
    "Beam",
    "Railing",
    "Gate",
    "Fence",
  ],
  Outdoor: [
    "Tree",
    "Hedge",
    "Bench",
    "Planter",
    "Pool",
    "Pergola",
    "Patio table",
    "Path light",
    ...poolSeats,
    "Lounger",
  ],
  "Living & dining": [
    "Sofa",
    "Armchair",
    "Ottoman",
    "Dining table",
    "Chair",
    "Coffee table",
    "TV console",
    "Television",
    "Rug",
    "Plant",
    "Floor lamp",
    "Stool",
  ],
  "Bedroom & office": [
    "Bed",
    "Wardrobe",
    "Nightstand",
    "Dresser",
    "Desk",
    "Bookshelf",
    "Office chair",
    "Computer",
  ],
  Kitchen: [
    "Counter",
    "Cabinet",
    "Sink",
    "Stove",
    "Oven",
    "Fridge",
    "Island",
    "Dishwasher",
  ],
  "Bathroom & laundry": ["Vanity", "Toilet", "Bath", "Shower", "Washer"],
};
export const outdoorGroups: Record<string, Kind[]> = {
  "Garden & lighting": ["Tree", "Hedge", "Planter", "Plant", "Path light"],
  "Outdoor living": [
    "Pool",
    ...poolSeats,
    "Lounger",
    "Pergola",
    "Bench",
    "Patio table",
    "Chair",
  ],
  Boundaries: ["Fence", "Gate", "Timber screen", "Railing"],
  Parking: ["Car", "SUV", "Parking bay"],
};
const aliases: Partial<Record<Kind, string>> = {
  Car: "porsche 911 sports coupe",
  SUV: "toyota land cruiser lc300 lc 300",
  "Path light": "lamp garden bollard lighting",
  Lounger: "sunbed lounge chair",
  "Sun lounger": "sunbed sun louger sunlounger pool deck chair",
  "Chaise lounge": "chaise longue reclining sofa lounge chair poolside",
  "In-pool lounger": "in pool lounger inpool tanning ledge pool chair",
  "Poolside daybed": "pool side day bed canopy cabana double sunbed",
  Stairs: "staircase steps stairway",
  Ladder: "loft attic hatch",
  Elevator: "lift shaft",
};
function Preview({ kind }: { kind: Kind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 112, 80);
    symbol(
      ctx,
      item(kind, 56, kind === "Door" ? 65 : 40),
      Math.max(...sizes[kind]) / 60,
      2.8,
      false,
    );
  }, [kind]);
  return <canvas width={224} height={160} ref={ref} />;
}
export function Catalog({
  select,
  outdoors,
}: {
  select: (kind: Kind) => void;
  outdoors?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [search, filter] = useState("");
  const [open, setOpen] = useState(false);
  const matches = Object.entries(outdoors ? outdoorGroups : groups)
    .map(([label, values]) => ({
      label,
      values: values.filter((k) =>
        (label + " " + k + " " + (aliases[k] ?? ""))
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
      ),
    }))
    .filter((g) => g.values.length);
  return (
    <>
      <button
        title="Browse objects"
        aria-label="Browse objects"
        onClick={() => {
          filter("");
          setOpen(true);
          ref.current?.showModal();
        }}
      >
        <LayoutGrid />
        {outdoors && "Objects"}
      </button>
      <dialog
        ref={ref}
        className="catalog"
        onClose={() => setOpen(false)}
        aria-label="Object library"
      >
        <div className="catalogTop">
          <h2>{outdoors ? "Outdoor objects" : "Object library"}</h2>
          <button
            aria-label="Close library"
            onClick={() => ref.current?.close()}
          >
            <X />
          </button>
        </div>
        <input
          type="search"
          placeholder="Search objects or categories"
          aria-label="Search objects"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        {open && (
          <div className="shelves">
            {!matches.length && <p>No matching objects</p>}
            {matches.map(({ label, values }) => (
              <section key={label}>
                <h3>{label}</h3>
                <div>
                  {values.map((k) => (
                    <button
                      key={k}
                      aria-label={"Place " + k}
                      onClick={() => {
                        ref.current?.close();
                        select(k);
                      }}
                    >
                      <Preview kind={k} />
                      {k}
                      <small>{sizes[k].join(" × ")} m</small>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </dialog>
    </>
  );
}
