import { useEffect, useRef, useState } from "react";
import { ChevronDown, SquareDashed, WandSparkles, X } from "lucide-react";
import { extents, region } from "./architecture";
import { symbol } from "./drawing";
import { furnishRoom } from "./furnish";
import { type Item } from "./objects";
import type { Plan } from "./plan";
import { area, detectRooms, footprint, purposes, type Purpose } from "./rooms";

type Props = {
  plan: Plan;
  below?: Plan;
  width: number;
  height: number;
  close: () => void;
  apply: (plan: Plan) => void;
};

function count(n: number) {
  return n + " item" + (n === 1 ? "" : "s");
}

export function FurnishDialog({
  plan,
  below,
  width,
  height,
  close,
  apply,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [analysis] = useState(() => detectRooms(plan, width, height, below));
  const { rooms, walls, unit } = analysis;
  const [choices, setChoices] = useState(() =>
    rooms.map((room) => ({
      purpose: room.purpose,
      items: furnishRoom(room),
    })),
  );
  const [current, setCurrent] = useState(false);
  const [active, setActive] = useState(-1);
  const additions = choices.flatMap((choice) => choice.items);
  function change(i: number, purpose: Purpose) {
    const items = furnishRoom(rooms[i], purpose);
    setChoices(choices.map((old, j) => (i === j ? { purpose, items } : old)));
    setCurrent(false);
  }
  const toGrid = (o: Item) => ({ ...o, x: o.x / unit, y: o.y / unit });

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  useEffect(() => {
    const canvas = preview.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const [x, y, w, d] = extents(walls, [0, 0, 1, 1]);
    function render() {
      if (!canvas) return;
      const { clientWidth: a, clientHeight: b } = canvas;
      const ratio = Math.min(2, window.devicePixelRatio);
      canvas.width = a * ratio;
      canvas.height = b * ratio;
      const scale = Math.min((a - 36) / w, (b - 36) / d);
      if (scale <= 0) return;
      ctx.scale(ratio, ratio);
      ctx.translate(
        (a - w * scale) / 2 - x * scale,
        (b - d * scale) / 2 - y * scale,
      );
      ctx.scale(scale, scale);
      rooms.forEach((room, i) => {
        ctx.fillStyle = active === i ? "#e0ede3" : "#fffef9";
        for (const r of room.runs) ctx.fillRect(...r);
      });
      ctx.fillStyle = "#364640";
      for (const r of walls) ctx.fillRect(...r);
      ctx.save();
      ctx.scale(unit, unit);
      const items = [...(plan.items ?? [])];
      if (!current)
        for (const { items: add } of choices) {
          for (const o of add)
            items.push({ ...o, x: o.x / unit, y: o.y / unit });
        }
      for (const rug of [true, false])
        for (const o of items) {
          if ((o.kind === "Rug") === rug)
            symbol(ctx, o, unit, height, false, plan.walls);
        }
      ctx.restore();
      ctx.scale(1 / scale, 1 / scale);
      ctx.font = "bold 12px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      rooms.forEach((room, i) => {
        const occupied = [...room.existing, ...choices[i].items]
          .filter((o) => o.kind !== "Rug")
          .map(footprint);
        const free = region(room.runs, occupied);
        const [u, v, s, t] = (free.length ? free : room.runs)
          .slice()
          .sort((a, b) => area(b) - area(a))[0];
        const px = (u + s / 2) * scale,
          py = (v + t / 2) * scale;
        ctx.beginPath();
        ctx.arc(px, py, active === i ? 13 : 11, 0, Math.PI * 2);
        ctx.fillStyle = "#215945";
        ctx.fill();
        ctx.strokeStyle = "white";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "white";
        ctx.fillText(String(i + 1), px, py + 0.5);
      });
    }
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    render();
    return () => observer.disconnect();
  }, [active, choices, current, height, plan, rooms, unit, walls]);

  return (
    <dialog
      className="furnishDialog"
      ref={dialog}
      onCancel={close}
      aria-labelledby="furnish-title"
    >
      <div className="dialogHead">
        <h2 id="furnish-title">Furnish rooms</h2>
        <button onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      {rooms.length ? (
        <>
          <p>
            Check each room’s purpose before adding furniture. Your existing
            items stay in place.
          </p>
          <div className="furnishBody">
            <div className="furnishPreview">
              <canvas
                ref={preview}
                aria-label={
                  current
                    ? "Current furniture layout"
                    : "Proposed furniture layout"
                }
              />
              <div>
                <button aria-pressed={current} onClick={() => setCurrent(true)}>
                  Current
                </button>
                <button
                  aria-pressed={!current}
                  onClick={() => setCurrent(false)}
                >
                  Proposed
                </button>
              </div>
            </div>
            <div className="roomList" onMouseLeave={() => setActive(-1)}>
              {rooms.map((room, i) => {
                const { purpose, items } = choices[i];
                const skip = purpose === "Keep as is" || purpose === "Hallway";
                return (
                  <label
                    key={i}
                    title={items.map((o) => o.kind).join(", ")}
                    onMouseEnter={() => setActive(i)}
                    data-active={active === i}
                  >
                    <b>{i + 1}</b>
                    <span>
                      <select
                        aria-label={"Room " + (i + 1) + " purpose"}
                        value={purpose}
                        onFocus={() => setActive(i)}
                        onBlur={() => setActive(-1)}
                        onChange={(e) => change(i, e.target.value as Purpose)}
                      >
                        {purposes.map((p) => (
                          <option key={p} value={p}>
                            {p === "Living"
                              ? "Living room"
                              : p === "Dining"
                                ? "Dining room"
                                : p}
                          </option>
                        ))}
                      </select>
                      <small data-added={items.length > 0}>
                        {room.area.toFixed(1)} m² ·{" "}
                        {skip
                          ? "Unchanged"
                          : items.length === 1
                            ? "+1 " + items[0].kind.toLowerCase()
                            : items.length
                              ? "+" + count(items.length)
                              : room.existing.length
                                ? "No additions"
                                : "No clear space"}
                      </small>
                    </span>
                    <ChevronDown aria-hidden="true" />
                  </label>
                );
              })}
            </div>
          </div>
          <div className="furnishActions">
            <span aria-live="polite">
              {!additions.length && "No items to add"}
            </span>
            <button onClick={close}>
              {additions.length ? "Cancel" : "Close"}
            </button>
            {additions.length > 0 && (
              <button
                className="primary"
                onClick={() =>
                  apply({
                    ...plan,
                    items: [...(plan.items ?? []), ...additions.map(toGrid)],
                  })
                }
              >
                <WandSparkles />
                Add {count(additions.length)}
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="furnishEmpty">
          <SquareDashed />
          <h3>No enclosed rooms yet</h3>
          <p>
            Use the Room tool to draw a room, or close the gaps between your
            walls.
          </p>
          <button className="primary" onClick={close}>
            Back to plan
          </button>
        </div>
      )}
    </dialog>
  );
}
