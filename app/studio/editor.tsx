import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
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
  WandSparkles,
  Trees,
} from "lucide-react";
import { drawArea, editWalls, floorName, servedLevels } from "./levels";
import { gridCoordinate, strokeRect, wallRects } from "./measured";
import { fitOpening } from "./architecture";
import { stairFlight } from "./stairs";
import type { Rect, Plan } from "./plan";
import { Catalog, groups, outdoorGroups } from "./catalog";
import {
  groundKinds,
  grounds,
  frontPorch,
  paintYard,
  yardAreas,
  yardPlacement,
  type Ground,
} from "./yard";
import { measureLevel } from "./structure";
import { FurnishDialog } from "./furnish-dialog";
import {
  connections,
  dimensions,
  isConnection,
  inPool,
  snap,
  item,
  opening,
  openingHeights,
  isWindow,
  type Item,
  type Kind,
} from "./objects";
import { renderPlan } from "./drawing";
import type { Marker } from "./scene";
import type { Design } from "./build";
import type { Position } from "./footprint";

type Point = [number, number];
type Tool =
  | "Surface"
  | "Select"
  | "Wall"
  | "Room"
  | "Floor"
  | "Void"
  | "Erase"
  | "Add"
  | "Pan";
type Props = {
  outdoors: boolean;
  design: Design;
  buildAbove: () => void;
  commit: (plan: Plan, revealInterior?: boolean) => void;
  undo?: () => void;
  redo?: () => void;
  marker: Marker | null;
  relocate: (pos: Position) => void;
};

export function Editor({
  outdoors,
  design,
  buildAbove,
  commit,
  undo,
  redo,
  marker,
  relocate,
}: Props) {
  const { plan, width, height } = design;
  const { w, h, source } = plan;
  const unit = width / w;
  const rasterScale =
    Math.min(3072, Math.max(1600, 3 * Math.max(w, h))) / Math.max(w, h);
  const maxZoom = Math.max(
    5,
    Math.min(50, Math.ceil((Math.max(w, h) * unit) / 6)),
  );
  const [mode, setMode] = useState<Tool>(() =>
    !outdoors && !plan.pixels.includes(1) && !plan.items?.length
      ? "Room"
      : "Select",
  );
  const [kind, choose] = useState<Kind>(outdoors ? "Tree" : "Sofa");
  const [ground, setGround] = useState<Ground>("Path");
  const [notice, setNotice] = useState("");
  const yard = useMemo(() => {
    if (!plan.yard) return;
    const layout = measureLevel(plan, width, height);
    const porch = frontPorch(layout, height);
    const areas = yardAreas(plan, layout.support, porch);
    return {
      layout,
      porch,
      areas,
      hasSpace: Array.from(areas.values()).some((rects) => rects.length),
    };
  }, [plan, width, height]);
  const [selected, pick] = useState(-1);
  const [centimetres, thickness] = useState(15);
  const strokeWidth = centimetres / 100 / unit;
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
  const [furnishing, setFurnishing] = useState(false);
  const area =
    mode === "Floor" ||
    mode === "Room" ||
    mode === "Void" ||
    mode === "Surface";
  const stack = useMemo(() => servedLevels(design), [design]);
  const active = design.active ?? 0;
  const lower = stack[active - 1];
  const connected = active < stack.length - 1;
  const incoming = lower?.plan.items?.filter(isConnection) ?? [];
  const linking = current && isConnection(current);
  const heights =
    current && opening(current) ? openingHeights(current, height) : null;
  const host =
    heights &&
    fitOpening(
      wallRects(plan),
      current.x,
      current.y,
      dimensions(current)[0] / unit,
      !!(current.turn % 2),
      unit,
    );
  const stair =
    current?.kind === "Stairs" && stairFlight(current, height, connected);
  const erase = mode === "Erase";
  const navigate = !!marker && mode === "Select";
  function tool(m: Tool) {
    setNotice("");
    setMode(m);
    changeSize(null);
    pick(-1);
  }
  function valid(o: Item) {
    if (!outdoors || !yard) return true;
    const message = yardPlacement(plan, yard.layout, o, yard.porch);
    setNotice(message);
    return !message;
  }
  function update(o: Item) {
    if (!valid(o)) return;
    commit({
      ...plan,
      items: items.map((old, i) => (i === selected ? o : old)),
    });
  }
  function add(o: Item) {
    if (!valid(o)) return;
    commit({ ...plan, items: [...items, o] });
    pick(items.length);
    setMode("Select");
  }
  function scale(next: number) {
    const z = Math.min(maxZoom, Math.max(1, next));
    setZoom(z);
    setPan(clampPan(pan.x, pan.y, z));
    if (next <= 1) {
      if (mode === "Pan") tool("Select");
    }
  }
  function clampPan(x: number, y: number, z: number) {
    const limit = (coordinate: number, size: number) => {
      const edge = (size * (1 - 1 / z)) / 2;
      return Math.max(-edge, Math.min(edge, coordinate));
    };
    return { x: limit(x, w), y: limit(y, h) };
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
      reference,
      grid,
      mode,
      lower?.plan,
      zoom,
      pan,
      connected,
      lower?.height,
      yard,
      ground,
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
    reference,
    grid,
    mode,
    lower,
    zoom,
    pan,
    connected,
    yard,
    ground,
  ]);
  function point(e: PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect();
    const snap = grid && mode !== "Select";
    const x =
      w / 2 - pan.x + (((e.clientX - r.left) / r.width - 0.5) * w) / zoom;
    const y =
      h / 2 - pan.y + (((e.clientY - r.top) / r.height - 0.5) * h) / zoom;
    return [gridCoordinate(x, w, unit, snap), gridCoordinate(y, h, unit, snap)];
  }
  function stroke(e: PointerEvent<HTMLCanvasElement>): Rect {
    return strokeRect(
      plan,
      origin.current!,
      point(e),
      area ? "area" : erase ? "erase" : "wall",
      strokeWidth,
    );
  }
  function hitTest(x: number, y: number) {
    let backdrop = -1;
    for (let i = items.length - 1; i >= 0; i--) {
      const object = items[i];
      if (outdoors && !object.outdoor && !groups.Outdoor.includes(object.kind))
        continue;
      const [a, b] = dimensions(object);
      const [dx, dy] = object.turn % 2 ? [b, a] : [a, b];
      if (
        Math.abs(x - object.x) * unit <= dx / 2 + 0.06 &&
        Math.abs(y - object.y) * unit <= dy / 2 + 0.06
      ) {
        if (
          object.kind !== "Rug" &&
          object.kind !== "Pool" &&
          object.kind !== "Pergola" &&
          object.kind !== "Parking bay"
        )
          return i;
        if (backdrop < 0) backdrop = i;
      }
    }
    return backdrop;
  }
  function down(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setNotice("");
    const [x, y] = point(e);
    if (mode === "Pan") {
      const rect = e.currentTarget.getBoundingClientRect();
      origin.current = [
        (e.clientX * w) / rect.width / zoom - pan.x,
        (e.clientY * h) / rect.height / zoom - pan.y,
      ];
      return;
    }
    if (mode === "Add") {
      const object = snap(plan, item(kind, x, y), unit);
      add(outdoors ? { ...object, outdoor: true } : object);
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
      setPan(
        clampPan(
          (e.clientX * w) / rect.width / zoom - a,
          (e.clientY * h) / rect.height / zoom - b,
          zoom,
        ),
      );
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
      const next =
        mode === "Surface"
          ? paintYard(
              plan,
              ground,
              stroke(e),
              yard?.porch
                ? [...yard.layout.support, yard.porch]
                : yard?.layout.support,
            )
          : drawArea(plan, width, stroke(e), mode, strokeWidth);
      if (next !== plan) commit(next);
      else if (mode === "Surface" && yard?.hasSpace)
        setNotice("Drag a rectangle outside the building and porch.");
    } else if (mode === "Wall" || erase) {
      commit(editWalls(plan, [stroke(e)], erase));
    }
    cancel();
  }
  function cancel() {
    origin.current = null;
    setDrag(null);
    setPreview(null);
  }
  function hint() {
    if (notice) return notice;
    if (outdoors && navigate)
      return "Tap the yard or a room to move the camera.";
    if (outdoors && !yard?.hasSpace)
      return "The building fills this lot. Add a border to start your yard.";
    if (navigate)
      return incoming.length || (connected && items.some(isConnection))
        ? "Tap a floor connection to face it. Press F or use the 3D button."
        : "Tap a room to move the camera.";
    if (linking)
      return current.kind === "Elevator"
        ? "The doors face the marked edge. Leave space in front on every floor."
        : "The arrow points up. Leave both ends clear for landings.";
    if (area && preview) {
      const a = preview[2] * unit,
        b = preview[3] * unit;
      return `${a.toFixed(2)} × ${b.toFixed(2)} m · ${(a * b).toFixed(2)} m²`;
    }
    if (mode === "Wall" && preview)
      return (Math.max(preview[2], preview[3]) * unit).toFixed(2) + " m long";
    switch (mode) {
      case "Surface":
        return ground === "Lawn"
          ? "Drag to restore lawn over a surface."
          : "Drag to draw a " + ground.toLowerCase() + ". Use Lawn to erase.";
      case "Room":
        return "Drag opposite corners to draw a room.";
      case "Floor":
        return "Drag to add a floor surface.";
      case "Void":
        return "Drag to cut a floor opening.";
      case "Pan":
        return "Drag the enlarged plan to pan.";
      case "Erase":
        return "Drag over a wall to cut an opening.";
      case "Wall":
        return "Drag to draw a horizontal or vertical wall.";
      case "Add":
        if(kind==="In-pool lounger") return "Tap inside a pool or place the lounger on dry ground.";
        return connections.some((k) => k === kind)
          ? `Tap the starting floor to place your ${kind.toLowerCase()}.`
          : "Tap the plan to place your " + kind.toLowerCase() + ".";
      case "Select":
        if(current?.kind==="In-pool lounger")
          return inPool(drag??current,items,unit) ? "The lounger sits in the water." : "Move the whole lounger inside the pool to set it in water.";
        if (outdoors)
          return current
            ? "Drag to move or adjust the size below."
            : "Choose a surface to draw or browse outdoor objects.";
        return incoming.length && !current
          ? "Edit faded connections on their starting floor."
          : "Select or drag furniture on the plan.";
    }
  }
  return (
    <>
      {!outdoors && (
        <div
          className="connectionTools"
          role="group"
          aria-label="Floor connections"
        >
          {connections.map((name) => (
            <button
              key={name}
              title={
                name === "Elevator"
                  ? "Place an elevator serving all floors above"
                  : "Connect to the next floor"
              }
              aria-pressed={mode === "Add" && kind === name}
              onClick={() => {
                if (mode === "Add" && kind === name) tool("Select");
                else {
                  choose(name);
                  tool("Add");
                }
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinejoin="round"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path
                  d={
                    name === "Stairs"
                      ? "M2 20h5v-5h5v-5h5V5h5M3 10l6-6M4 4h5v5"
                      : name === "Ladder"
                        ? "M6 21 8 3M16 21l2-18M8 6h9M7 10h10M7 14h10M6 18h10"
                        : "M4 21V9h16v12H4Zm8-12v12M5 6l3-3 3 3m2-3 3 3 3-3"
                  }
                />
              </svg>
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="editBar">
        {outdoors && (
          <Catalog
            outdoors
            select={(k) => {
              choose(k);
              tool("Add");
            }}
          />
        )}
        {(
          [
            ["Select", MousePointer2],
            ["Wall", PencilLine],
            ["Room", Square],
            ["Floor", Layers],
            ["Erase", Eraser],
            ["Pan", Hand],
          ] as const
        )
          .filter(([m]) => !outdoors || m === "Select" || m === "Pan")
          .map(([m, Icon]) => (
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
          title="Snap to 10 cm grid"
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
      {outdoors ? (
        <div className="groundTools" role="group" aria-label="Outdoor surfaces">
          {groundKinds.map((k) => (
            <button
              key={k}
              aria-pressed={mode === "Surface" && ground === k}
              onClick={() => {
                setGround(k);
                tool(mode === "Surface" && ground === k ? "Select" : "Surface");
              }}
            >
              <span
                data-surface={k}
                style={{ backgroundColor: grounds[k].swatch }}
              />
              {k}
            </button>
          ))}
        </div>
      ) : (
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
              <button
                aria-pressed={mode === "Void"}
                onClick={() => tool("Void")}
              >
                Cut out
              </button>
              <button
                onClick={() =>
                  commit({ ...plan, floor: undefined, slabs: undefined })
                }
              >
                Auto
              </button>
            </>
          ) : (
            <span>
              {grid ? "10 cm snap" : "Free"} · {+width.toFixed(2)} ×{" "}
              {(h * unit).toFixed(2)} m
            </span>
          )}
          <button
            className="furnishOpen"
            aria-haspopup="dialog"
            onClick={() => setFurnishing(true)}
          >
            <WandSparkles />
            Furnish
          </button>
        </div>
      )}
      {furnishing && (
        <FurnishDialog
          plan={plan}
          width={width}
          height={height}
          below={lower?.plan}
          close={() => setFurnishing(false)}
          apply={(next) => {
            setFurnishing(false);
            tool("Select");
            commit(next, true);
          }}
        />
      )}
      <div className="paper">
        <canvas
          ref={canvas}
          width={Math.round(w * rasterScale)}
          height={Math.round(h * rasterScale)}
          aria-label="Floor plan drawing surface"
          data-tool={mode}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={finish}
          onLostPointerCapture={cancel}
        />
        {marker && (
          <svg
            className="walkMarker"
            aria-hidden="true"
            style={{
              maxWidth: Math.round(w * rasterScale),
              maxHeight: Math.round(h * rasterScale),
            }}
            viewBox={`0 0 ${w} ${h}`}
          >
            <g
              transform={`translate(${w / 2 + (marker.x + pan.x - w / 2) * zoom} ${h / 2 + (marker.y + pan.y - h / 2) * zoom}) rotate(${(-marker.heading * 180) / Math.PI}) scale(${Math.max(h, w) / 400})`}
            >
              <path d="M0 0 -24 -38 H24 Z" fill="#0b7e673c" />
              <circle r="7" fill="#086854" stroke="white" strokeWidth="2" />
            </g>
          </svg>
        )}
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
      <p className="editHelp" role="status">
        {hint()}
      </p>
      {linking && !navigate && (
        <div className="connectionInfo">
          {connected ? (
            <span>
              {current.kind === "Elevator"
                ? "Elevator serves " +
                  floorName(active) +
                  " through " +
                  floorName(stack.length - 1) +
                  "."
                : current.kind +
                  " to " +
                  floorName(active + 1) +
                  " · Automatic opening"}
            </span>
          ) : (
            <>
              <span>Copy walls, openings and slab without furniture.</span>
              <button className="soft" onClick={buildAbove}>
                <Plus />
                Build floor above
              </button>
            </>
          )}
        </div>
      )}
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
          <output>{centimetres} cm</output>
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
        {!outdoors && (
          <Catalog
            select={(k) => {
              choose(k);
              tool("Add");
            }}
          />
        )}
        <label className="objectSelect">
          {outdoors ? <Trees /> : <Armchair />}
          <select
            aria-label="Object type"
            value={current?.kind ?? kind}
            onChange={(e) => {
              const k = e.target.value as Kind;
              choose(k);
              if (current)
                update({
                  ...current,
                  kind: k,
                  scale: 1,
                  span: undefined,
                  head: undefined,
                  sill: undefined,
                });
              else tool("Add");
            }}
          >
            {Object.entries(outdoors ? outdoorGroups : groups).map(
              ([label, values]) => (
                <optgroup label={label} key={label}>
                  {values.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </optgroup>
              ),
            )}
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
          {[
            "Width",
            "Depth",
            "X",
            "Y",
            ...(heights
              ? ["Head", ...(isWindow(current.kind) ? ["Sill"] : [])]
              : []),
          ].map((name, i) => {
            const [a, b] = dimensions(current);
            const depth = host ? host.rect[current.turn % 2 ? 2 : 3] * unit : b;
            const value = +[
              a,
              depth,
              current.x * unit,
              current.y * unit,
              heights?.head ?? 0,
              heights?.sill ?? 0,
            ][i].toFixed(3);
            const limit =
              i === 2
                ? width
                : i === 3
                  ? h * unit
                  : i === 4
                    ? height
                    : i === 5
                      ? +(heights!.head - 0.1).toFixed(3)
                      : Math.max(width, h * unit);
            return (
              <label key={name}>
                {name} (m)
                <input
                  type="number"
                  aria-label={"Object " + name}
                  key={selected + "-" + value + "-" + notice}
                  defaultValue={value}
                  min={
                    i < 2
                      ? 0.05
                      : i === 4
                        ? +(heights!.sill + 0.1).toFixed(3)
                        : 0
                  }
                  readOnly={i === 1 && !!host}
                  title={
                    i === 1 && host ? "Matches the wall thickness" : undefined
                  }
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
                    if (i >= 4)
                      update({ ...current, [i === 4 ? "head" : "sill"]: n });
                    else if (i < 2)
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
          {heights && (
            <span className="dimensionNote">
              Head{isWindow(current.kind) ? " and sill" : ""} measured from the
              finished floor.{host ? " Depth follows the wall." : ""}
            </span>
          )}
          {stair && (
            <span className="dimensionNote">
              {stair.risers} risers at {(stair.riser * 100).toFixed(1)} cm ·{" "}
              {(stair.tread * 100).toFixed(1)} cm treads ·{" "}
              {stair.rise.toFixed(2)} m rise
            </span>
          )}
        </div>
      )}
    </>
  );
}
