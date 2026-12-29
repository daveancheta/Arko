import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  Plus,
  Square,
  Grid2x2,
  Layers,
  Minus,
  Hand,
  MousePointer2,
  PencilLine,
  Eraser,
  RotateCw,
  Trash2,
  Armchair,
  Undo2,
  Redo2,
  Maximize2,
  Copy,
  ChevronDown,
} from "lucide-react";
import { drawArea } from "./levels";
import { paint, type Rect, type Plan } from "./plan";
import { Catalog, groups } from "./catalog";
import {
  dimensions,
  bounds,
  snap,
  item,
  type Item,
  type Kind,
} from "./objects";
import { renderPlan } from "./drawing";
import type { Marker } from "./scene";
import type { Design } from "./build";
import type { Position } from "./footprint";

type Point = [number, number];
type Tool =
  | "Select"
  | "Wall"
  | "Room"
  | "Floor"
  | "Void"
  | "Erase"
  | "Add"
  | "Pan";
type Props = {
  design: Design;
  commit: (plan: Plan) => void;
  undo?: () => void;
  redo?: () => void;
  marker: Marker | null;
  relocate: (pos: Position) => void;
};

export function Editor({
  design,
  commit,
  undo,
  redo,
  marker,
  relocate,
}: Props) {
  const { plan, width, height } = design;
  const { w, h, source } = plan;
  const unit = width / w;
  const rasterScale = Math.min(3, 3072 / Math.max(w, h));
  const maxZoom = Math.max(
    5,
    Math.min(50, Math.ceil((Math.max(w, h) * unit) / 6)),
  );
  const snapSize = Math.max(0.1, unit);
  const [mode, setMode] = useState<Tool>(() =>
    !plan.pixels.includes(1) && !plan.items?.length ? "Room" : "Select",
  );
  const [kind, choose] = useState<Kind>("Sofa");
  const [selected, pick] = useState(-1);
  const [centimetres, thickness] = useState(16);
  const [reference, opacity] = useState(mode === "Wall" ? 0.8 : 0.45);
  const [adjustedSize, changeSize] = useState<number | null>(null);
  const [drag, setDrag] = useState<Item | null>(null);
  const [preview, setPreview] = useState<Rect | null>(null);
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 });
  const origin = useRef<Point | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const items = plan.items ?? [];
  const current = items[selected];
  const [grid, setGrid] = useState(true);
  const area = mode === "Floor" || mode === "Room" || mode === "Void";
  const below = design.others?.[(design.active ?? 0) - 1]?.plan;
  const erase = mode === "Erase";
  const navigate = !!marker && mode === "Select";
  function tool(m: Tool) {
    setMode(m);
    changeSize(null);
    pick(-1);
  }
  function update(o: Item) {
    commit({
      ...plan,
      items: items.map((old, i) => (i === selected ? o : old)),
    });
  }
  function add(o: Item) {
    commit({ ...plan, items: [...items, o] });
    pick(items.length);
    setMode("Select");
  }
  function scale(next: number) {
    setZoom(Math.min(maxZoom, Math.max(1, next)));
    if (next <= 1) {
      setPan({ x: 0, y: 0 });
      if (mode === "Pan") tool("Select");
    }
  }
  useEffect(() => {
    renderPlan(
      canvas.current!,
      plan,
      width,
      height,
      selected,
      current && adjustedSize !== null
        ? { ...current, scale: adjustedSize }
        : drag,
      preview,
      erase,
      marker,
      reference,
      grid,
      mode,
      below,
    );
  }, [
    plan,
    width,
    height,
    selected,
    current,
    adjustedSize,
    drag,
    preview,
    erase,
    marker,
    reference,
    grid,
    mode,
    below,
  ]);
  function point(e: PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect();
    const snapGrid = (p: number, limit: number) =>
      grid && mode !== "Select"
        ? Math.min(
            limit - 1,
            Math.round((Math.round((p * unit) / snapSize) * snapSize) / unit),
          )
        : p;
    const raw: Point = [
      Math.max(
        0,
        Math.min(w - 1, Math.floor(((e.clientX - r.left) * w) / r.width)),
      ),
      Math.max(
        0,
        Math.min(h - 1, Math.floor(((e.clientY - r.top) * h) / r.height)),
      ),
    ];
    return [snapGrid(raw[0], w), snapGrid(raw[1], h)];
  }
  function stroke(e: PointerEvent<HTMLCanvasElement>): Rect {
    const [x, y] = origin.current!,
      [a, b] = point(e);
    const dx = Math.abs(x - a),
      dy = Math.abs(y - b),
      t = Math.max(1, Math.round(centimetres / 100 / unit)),
      r = Math.floor(t / 2);
    if (area) return [Math.min(x, a), Math.min(y, b), dx + 1, dy + 1];
    if (erase) return [Math.min(a, x) - r, Math.min(b, y) - r, dx + t, dy + t];
    return dx >= dy
      ? [Math.min(x, a) - r, y - r, dx + t, t]
      : [x - r, Math.min(b, y) - r, t, dy + t];
  }
  function hitTest(x: number, y: number) {
    let rug = -1;
    for (let i = items.length - 1; i >= 0; i--) {
      const [l, t, a, b] = bounds(items[i], unit);
      if (x >= l - 2 && x <= l + a + 2 && y >= t - 2 && y <= t + b + 2) {
        if (items[i].kind !== "Rug") return i;
        rug = i;
      }
    }
    return rug;
  }
  function down(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    if (mode === "Pan") {
      origin.current = [e.clientX - pan.x, e.clientY - pan.y];
      return;
    }
    if (mode === "Add") {
      add(snap(plan, item(kind, x, y), unit));
      return;
    }
    if (navigate) {
      relocate({ x, y });
      return;
    }
    if (mode === "Select") {
      const hit = hitTest(x, y);
      pick(hit);
      if (hit >= 0) origin.current = [x, y];
      return;
    }
    origin.current = [x, y];
    setPreview(stroke(e));
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || !origin.current) return;
    const [a, b] = origin.current;
    if (mode === "Pan") {
      const rect = e.currentTarget.getBoundingClientRect();
      const clamp = (v: number, size: number) =>
        Math.min(size * 0.44, Math.max(-size * 0.44, v));
      setPan({
        x: clamp(e.clientX - a, rect.width),
        y: clamp(e.clientY - b, rect.height),
      });
    } else if (mode === "Select" && current) {
      const [x, y] = point(e);
      setDrag({
        ...current,
        x: Math.max(0, Math.min(w, current.x + x - a)),
        y: Math.max(0, Math.min(h, current.y + y - b)),
      });
    } else if (mode === "Wall" || erase || area) setPreview(stroke(e));
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || !origin.current) return;
    if (mode === "Select" && drag) update(snap(plan, drag, unit));
    if (area) {
      const next = drawArea(
        plan,
        width,
        stroke(e),
        mode,
        Math.max(1, Math.round(centimetres / 100 / unit)),
      );
      if (next !== plan) commit(next);
    } else if (mode === "Wall" || erase) {
      const next = { ...plan, pixels: plan.pixels.slice() };
      paint(next, stroke(e), erase);
      commit(next);
    }
    cancel();
  }
  function cancel() {
    origin.current = null;
    setDrag(null);
    setPreview(null);
  }
  const hint =
    mode === "Room"
      ? "Drag opposite corners to draw a room."
      : mode === "Floor"
        ? "Drag to add a floor surface."
        : mode === "Void"
          ? "Drag to cut a floor opening."
          : navigate
            ? "Tap a room to move the camera."
            : mode === "Pan"
              ? "Drag the enlarged plan to pan."
              : mode === "Add"
                ? "Tap the plan to place your " + kind.toLowerCase() + "."
                : mode === "Select"
                  ? "Select or drag furniture on the plan."
                  : erase
                    ? "Drag over a wall to cut an opening."
                    : "Drag to draw a horizontal or vertical wall.";
  return (
    <>
      <div className="editBar">
        {(
          [
            ["Select", MousePointer2],
            ["Wall", PencilLine],
            ["Room", Square],
            ["Floor", Layers],
            ["Erase", Eraser],
            ["Pan", Hand],
          ] as const
        ).map(([m, Icon]) => (
          <button
            key={m}
            title={m}
            aria-label={m}
            aria-pressed={mode === m}
            onClick={() => {
              if (m === "Pan" && zoom === 1) setZoom(1.6);
              tool(m);
            }}
          >
            <Icon />
            {m}
          </button>
        ))}
        <button
          aria-label="Snap to grid"
          title={`Snap to ${Math.round(snapSize * 100)} cm grid`}
          aria-pressed={grid}
          onClick={() => setGrid(!grid)}
        >
          <Grid2x2 />
          Snap
        </button>
        <span />
        <button
          title="Undo"
          aria-label="Undo"
          disabled={!undo}
          onClick={() => {
            tool("Select");
            undo?.();
          }}
        >
          <Undo2 />
          Undo
        </button>
        <button
          title="Redo"
          aria-label="Redo"
          disabled={!redo}
          onClick={() => {
            tool("Select");
            redo?.();
          }}
        >
          <Redo2 />
          Redo
        </button>
      </div>
      <div className="drawMode">
        <strong>{mode}</strong>
        {mode === "Floor" || mode === "Void" ? (
          <>
            <button
              aria-pressed={mode === "Floor"}
              onClick={() => tool("Floor")}
            >
              Add surface
            </button>
            <button aria-pressed={mode === "Void"} onClick={() => tool("Void")}>
              Cut out
            </button>
            <button onClick={() => commit({ ...plan, floor: undefined })}>
              Auto
            </button>
          </>
        ) : (
          <span>
            {grid ? Math.round(snapSize * 100) + " cm snap" : "Free"} ·{" "}
            {+width.toFixed(2)} × {(h * unit).toFixed(2)} m
          </span>
        )}
      </div>
      <div className="paper">
        <canvas
          ref={canvas}
          width={Math.round(w * rasterScale)}
          height={Math.round(h * rasterScale)}
          style={{
            transform:
              "translate(" + pan.x + "px," + pan.y + "px) scale(" + zoom + ")",
          }}
          aria-label="Floor plan drawing surface"
          data-tool={mode}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={finish}
          onLostPointerCapture={cancel}
        />
        <div className="magnify">
          <button
            disabled={zoom === 1}
            aria-label="Zoom out plan"
            onClick={() =>
              scale(zoom > 5 ? Math.max(5, zoom / 1.5) : zoom - 0.5)
            }
          >
            <Minus />
          </button>
          <button aria-label="Fit plan" onClick={() => scale(1)}>
            {zoom === 1 ? "100%" : <Maximize2 />}
          </button>
          <button
            disabled={zoom >= maxZoom}
            aria-label="Zoom in plan"
            onClick={() => scale(zoom >= 5 ? zoom * 1.5 : zoom + 0.5)}
          >
            <Plus />
          </button>
        </div>
      </div>
      <p className="editHelp">
        {area && preview
          ? (preview[2] * unit).toFixed(2) +
            " × " +
            (preview[3] * unit).toFixed(2) +
            " m · " +
            (preview[2] * preview[3] * unit * unit).toFixed(2) +
            " m²"
          : mode === "Wall" && preview
            ? (Math.max(preview[2], preview[3]) * unit).toFixed(2) + " m long"
            : hint}
      </p>
      {(mode === "Wall" || mode === "Room" || erase) && (
        <label className="inline">
          {erase ? "Eraser" : "Thickness"}
          <input
            aria-label="Stroke width"
            type="range"
            min="6"
            max="48"
            value={centimetres}
            onChange={(e) => thickness(+e.target.value)}
          />
          <output>
            {Math.round(
              Math.max(1, Math.round(centimetres / (100 * unit))) * unit * 100,
            )}{" "}
            cm
          </output>
        </label>
      )}
      {source && (
        <label className="inline">
          Reference
          <input
            aria-label="Reference opacity"
            type="range"
            min="0"
            max="1"
            step=".05"
            value={reference}
            onChange={(e) => opacity(+e.target.value)}
          />
        </label>
      )}
      <div className="palette">
        <Catalog
          select={(k) => {
            choose(k);
            tool("Add");
          }}
        />
        <label className="objectSelect">
          <Armchair />
          <select
            aria-label="Object type"
            value={current?.kind ?? kind}
            onChange={(e) => {
              const k = e.target.value as Kind;
              choose(k);
              if (current)
                update({ ...current, kind: k, scale: 1, span: undefined });
              else tool("Add");
            }}
          >
            {Object.entries(groups).map(([label, values]) => (
              <optgroup label={label} key={label}>
                {values.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <ChevronDown />
        </label>
        {current ? (
          <>
            <button
              title="Rotate"
              aria-label="Rotate"
              onClick={() =>
                update({ ...current, turn: (current.turn + 1) % 4 })
              }
            >
              <RotateCw />
            </button>
            <button
              title="Duplicate"
              aria-label="Duplicate"
              onClick={() =>
                add({
                  ...current,
                  x: Math.min(w - 1, current.x + 15),
                  y: Math.min(h - 1, current.y + 15),
                })
              }
            >
              <Copy />
            </button>
            <button
              title="Delete"
              aria-label="Delete"
              onClick={() => {
                commit({
                  ...plan,
                  items: items.filter((_, i) => i !== selected),
                });
                pick(-1);
              }}
            >
              <Trash2 />
            </button>
            <label className="inline">
              Size
              <input
                type="range"
                min={Math.min(current.scale, 0.4)}
                max={Math.max(current.scale, 2.5)}
                step=".05"
                value={adjustedSize ?? current.scale}
                onChange={(e) => {
                  if (e.currentTarget.matches(":active"))
                    changeSize(+e.target.value);
                  else update({ ...current, scale: +e.target.value });
                }}
                onPointerDown={(e) =>
                  e.currentTarget.setPointerCapture(e.pointerId)
                }
                onLostPointerCapture={(e) => {
                  const scale = +e.currentTarget.value;
                  if (current.scale !== scale) update({ ...current, scale });
                  changeSize(null);
                }}
              />
              <output>
                {Math.round((adjustedSize ?? current.scale) * 100)}%
              </output>
            </label>
          </>
        ) : (
          <button
            className="soft"
            aria-pressed={mode === "Add"}
            onClick={() => tool(mode === "Add" ? "Select" : "Add")}
          >
            <Plus />
            Place
          </button>
        )}
      </div>
      {current && (
        <div className="precision">
          {["Width", "Depth", "X", "Y"].map((name, i) => {
            const [a, b] = dimensions(current);
            const value = +[a, b, current.x * unit, current.y * unit][
              i
            ].toFixed(3);
            const limit =
              i === 2 ? width : i === 3 ? h * unit : Math.max(width, h * unit);
            return (
              <label key={name}>
                {name} (m)
                <input
                  type="number"
                  aria-label={"Object " + name}
                  key={selected + "-" + value}
                  defaultValue={value}
                  min={i < 2 ? 0.05 : 0}
                  max={limit}
                  step="any"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") {
                      e.currentTarget.value = String(value);
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={(e) => {
                    const n = e.currentTarget.valueAsNumber;
                    if (
                      !Number.isFinite(n) ||
                      !e.currentTarget.validity.valid
                    ) {
                      e.currentTarget.value = String(value);
                      return;
                    }
                    if (n === value) return;
                    if (i < 2)
                      update({
                        ...current,
                        scale: 1,
                        span: i === 0 ? [n, b] : [a, n],
                      });
                    else
                      update(
                        snap(
                          plan,
                          { ...current, [i === 2 ? "x" : "y"]: n / unit },
                          unit,
                        ),
                      );
                  }}
                />
              </label>
            );
          })}
        </div>
      )}
    </>
  );
}
