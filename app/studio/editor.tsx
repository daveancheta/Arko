import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  Plus,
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
import { paint, type Rect, type Plan } from "./plan";
import { bounds, snap, item, sizes, type Item, type Kind } from "./objects";
import { renderPlan } from "./drawing";
import type { Marker } from "./scene";
import type { Design } from "./build";
import type { Position } from "./footprint";

type Point = [number, number];
type Tool = "Select" | "Wall" | "Erase" | "Add" | "Pan";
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
  const [mode, setMode] = useState<Tool>(() =>
    source && !plan.pixels.includes(1) ? "Wall" : "Select",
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
    setZoom(Math.min(5, Math.max(1, next)));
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
  ]);
  function point(e: PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(
        0,
        Math.min(w - 1, Math.floor(((e.clientX - r.left) * w) / r.width)),
      ),
      Math.max(
        0,
        Math.min(h - 1, Math.floor(((e.clientY - r.top) * h) / r.height)),
      ),
    ];
  }
  function stroke(e: PointerEvent<HTMLCanvasElement>): Rect {
    const [x, y] = origin.current!,
      [a, b] = point(e);
    const dx = Math.abs(x - a),
      dy = Math.abs(y - b),
      t = Math.max(1, Math.round(centimetres / 100 / unit)),
      r = Math.floor(t / 2);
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
    } else if (mode === "Wall" || erase) setPreview(stroke(e));
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || !origin.current) return;
    if (mode === "Select" && drag) update(snap(plan, drag, unit));
    if (mode === "Wall" || erase) {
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
  const hint = navigate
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
            {m === "Wall" && m}
          </button>
        ))}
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
        </button>
      </div>
      <div className="paper">
        <canvas
          ref={canvas}
          width={w * 3}
          height={h * 3}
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
            onClick={() => scale(zoom - 0.5)}
          >
            <Minus />
          </button>
          <button aria-label="Fit plan" onClick={() => scale(1)}>
            {zoom === 1 ? "100%" : <Maximize2 />}
          </button>
          <button
            disabled={zoom >= 5}
            aria-label="Zoom in plan"
            onClick={() => scale(zoom + 0.5)}
          >
            <Plus />
          </button>
        </div>
      </div>
      <p className="editHelp">
        {mode === "Wall" && preview
          ? (Math.max(preview[2], preview[3]) * unit).toFixed(2) + " m long"
          : hint}
      </p>
      {(mode === "Wall" || erase) && (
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
        <label className="objectSelect">
          <Armchair />
          <select
            aria-label="Object type"
            value={current?.kind ?? kind}
            onChange={(e) => {
              const k = e.target.value as Kind;
              choose(k);
              if (current) update({ ...current, kind: k, scale: 1 });
              else tool("Add");
            }}
          >
            {Object.keys(sizes).map((k) => (
              <option key={k}>{k}</option>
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
    </>
  );
}
