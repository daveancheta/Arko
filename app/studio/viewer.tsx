"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  House,
  Armchair,
  Footprints,
  Map as MapIcon,
  Trees,
  Box,
  Maximize,
  Minimize,
  Compass,
  Minus,
  Plus,
  Sun,
  Moon,
  X,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Scan,
  DoorOpen,
  DoorClosed,
  ArrowUpDown,
} from "lucide-react";
import { floorName } from "./levels";
import type { Route, Stop } from "./routes";
import type { Design } from "./build";
import type { DoorAction } from "./walk";
import { defaultLighting } from "./lighting";
import {
  createScene,
  type Options,
  type SceneApi,
  type Marker,
  type Move,
} from "./scene";

type Props = {
  design: Design;
  options: Options;
  set: (v: Options) => void;
  sceneRef: RefObject<SceneApi | null>;
  onMarker: (marker: Marker | null) => void;
  changeFloor: (index: number) => void;
  expanded: boolean;
  expand: () => void;
};

function TravelAction({
  route,
  go,
}: {
  route: Route;
  go: (stop: Stop) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const { stops, kind } = route;
  const choose = stops.length > 1;
  const single = stops[0];
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "f" ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector("dialog[open]") ||
        (event.target instanceof HTMLElement &&
          event.target.closest("input,select,textarea"))
      )
        return;
      event.preventDefault();
      trigger.current?.click();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  if (!choose && single.blocked)
    return (
      <div className="doorAction travelAction" role="status">
        Check {kind.toLowerCase()} landings
      </div>
    );
  return (
    <>
      <button
        className="doorAction travelAction"
        ref={trigger}
        aria-keyshortcuts="F"
        onClick={() => (choose ? picker.current?.showModal() : go(single))}
      >
        <ArrowUpDown />
        {choose ? "Choose floor" : kind + " to " + floorName(single.floor)}
        <kbd aria-hidden="true">F</kbd>
      </button>
      {choose && (
        <dialog ref={picker} className="menuDialog" aria-label="Elevator">
          <div className="dialogHead">
            <h2>Elevator</h2>
            <button
              onClick={() => picker.current?.close()}
              aria-label="Close elevator"
            >
              <X />
            </button>
          </div>
          {stops.map((stop) => (
            <button
              key={stop.floor}
              disabled={stop.blocked}
              onClick={() => {
                picker.current?.close();
                go(stop);
              }}
            >
              <ArrowUpDown />
              {floorName(stop.floor)}
              {stop.blocked && <small>Check landing</small>}
            </button>
          ))}
        </dialog>
      )}
    </>
  );
}

const presets = [
  ["Morning", 8],
  ["Noon", 12],
  ["Evening", 17],
  ["Night", 20],
] as const;

function clock(time: number) {
  const hours = Math.floor(time) % 12 || 12;
  const minutes = String(Math.round((time % 1) * 60)).padStart(2, "0");
  return `${hours}:${minutes} ${time < 12 ? "AM" : "PM"}`;
}

function Lighting({ options, set }: Pick<Props, "options" | "set">) {
  const { time, rotation, exposure, lamps } = options;
  const [open, setOpen] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const ev = `${exposure > 0 ? "+" : ""}${exposure.toFixed(1)} EV`;

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (!controls.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={controls}>
      <button
        className="lightingTrigger"
        aria-label="Lighting"
        aria-describedby="lighting-time"
        aria-expanded={open}
        aria-controls={open ? "lighting-panel" : undefined}
        title="Lighting"
        onClick={() => setOpen(!open)}
      >
        {time >= 6 && time < 18 ? <Sun /> : <Moon />}
        <span id="lighting-time">{clock(time)}</span>
      </button>
      {open && (
        <div
          id="lighting-panel"
          className="lightingPanel floating"
          role="group"
          aria-label="Lighting settings"
        >
          <div className="lightingHead">
            <strong>Lighting</strong>
            <button onClick={() => set({ ...options, ...defaultLighting })}>
              Reset
            </button>
            <button aria-label="Close lighting" onClick={close}>
              <X />
            </button>
          </div>
          <label>
            Time of day
            <span aria-hidden="true">{clock(time)}</span>
            <input
              className="daylightTrack"
              type="range"
              min={0}
              max={23.75}
              step={0.25}
              value={time}
              aria-valuetext={clock(time)}
              onChange={(e) =>
                set({ ...options, time: e.target.valueAsNumber })
              }
            />
          </label>
          <div className="lightingPresets">
            {presets.map(([name, hour]) => (
              <button
                key={name}
                title={clock(hour)}
                aria-pressed={time === hour}
                onClick={() => set({ ...options, time: hour })}
              >
                {name}
              </button>
            ))}
          </div>
          <label>
            Sun direction
            <span aria-hidden="true">{rotation}°</span>
            <input
              type="range"
              min={-180}
              max={180}
              value={rotation}
              aria-valuetext={`${rotation} degrees`}
              onChange={(e) =>
                set({ ...options, rotation: e.target.valueAsNumber })
              }
            />
          </label>
          <label>
            Exposure
            <span aria-hidden="true">{ev}</span>
            <input
              type="range"
              min={-1.5}
              max={1.5}
              step={0.1}
              value={exposure}
              aria-valuetext={ev}
              onChange={(e) =>
                set({ ...options, exposure: e.target.valueAsNumber })
              }
            />
          </label>
          <div className="lampModes" role="group" aria-label="Interior lamps">
            <span>Interior lamps</span>
            {(["auto", "on", "off"] as const).map((mode) => (
              <button
                key={mode}
                aria-pressed={lamps === mode}
                onClick={() => set({ ...options, lamps: mode })}
              >
                {mode[0].toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Viewer({
  design,
  options,
  set,
  sceneRef,
  onMarker,
  changeFloor,
  expanded,
  expand,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [message, status] = useState("");
  const [basic, setBasic] = useState(false);
  const [door, setDoor] = useState<DoorAction>(null);
  const [route, setRoute] = useState<Route>();
  const arrival = useRef<Stop | null>(null);
  const { view, setting } = options;
  const walking = view === "Walk";
  useEffect(() => {
    const scene = createScene(host.current!, onMarker, setDoor, setRoute);
    sceneRef.current = scene;
    return () => {
      sceneRef.current = null;
      scene.dispose();
    };
  }, [sceneRef, onMarker]);
  useEffect(() => {
    const info = sceneRef.current?.update(design, options);
    const stop = arrival.current;
    if (stop && stop.floor === (design.active ?? 0)) {
      sceneRef.current?.walkTo(stop, stop.heading);
      arrival.current = null;
    }
    const frame = requestAnimationFrame(() => {
      setBasic(!info?.webgl);
      status(
        !info?.webgl
          ? "Basic preview · Enable WebGL for landscaping"
          : info.warning
            ? info.warning
            : !info.hasWalls
              ? design.plan.yard
                ? ""
                : "Draw a wall to start building"
              : !info.closed && !design.plan.floor
                ? "Open outline · Using a rectangular base"
                : design.roof === "Gable" &&
                    !info.pitched &&
                    view === "Exterior"
                  ? "Flat roof fitted to this footprint"
                  : "",
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [sceneRef, design, options, view]);

  return (
    <>
      <div ref={host} className="model" data-walk={walking} />
      <div className="viewBar floating">
        {(
          [
            ["Exterior", House],
            ["Interior", Armchair],
            ["Walk", Footprints],
          ] as const
        ).map(([v, Icon]) => (
          <button
            key={v}
            aria-pressed={view === v}
            onClick={() => {
              if (view === v) sceneRef.current?.reset();
              else set({ ...options, view: v });
            }}
          >
            <Icon />
            {v}
          </button>
        ))}
      </div>
      <button
        className="expand floating"
        title={expanded ? "Exit fullscreen (Esc)" : "Fullscreen 3D view"}
        aria-label={expanded ? "Exit fullscreen" : "Fullscreen 3D view"}
        onClick={expand}
      >
        {expanded ? <Minimize /> : <Maximize />}
      </button>
      {message && (
        <div className="sceneNotice" role="status">
          {message}
        </div>
      )}
      <div hidden={basic} className="environment floating">
        <label>
          {setting === "Neighborhood" ? (
            <House />
          ) : setting === "Studio" ? (
            <Box />
          ) : (
            <Trees />
          )}
          <span>{setting}</span>
          <ChevronDown />
          <select
            aria-label="Background"
            value={setting}
            onChange={(e) =>
              set({ ...options, setting: e.target.value as Options["setting"] })
            }
          >
            <option>Neighborhood</option>
            <option>Woodland</option>
            <option>Studio</option>
          </select>
        </label>
        <Lighting options={options} set={set} />
      </div>
      <div className="orbit floating">
        {!walking && (
          <>
            <button
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => sceneRef.current?.zoom(0.83)}
            >
              <Plus />
            </button>
            <button
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => sceneRef.current?.zoom(1.2)}
            >
              <Minus />
            </button>
            <button
              title="Top view"
              aria-label="Top view"
              onClick={() => sceneRef.current?.reset(true)}
            >
              <MapIcon />
            </button>
          </>
        )}
        <button
          title="Reset view"
          aria-label="Reset view"
          onClick={() => sceneRef.current?.reset()}
        >
          {walking ? <Compass /> : <Scan />}
        </button>
      </div>
      {walking && (
        <div className="dpad">
          {(
            [
              ["left", ArrowLeft],
              ["forward", ArrowUp],
              ["back", ArrowDown],
              ["right", ArrowRight],
            ] as const
          ).map(([dir, Icon]) => (
            <button
              className={"floating " + dir}
              key={dir}
              aria-label={"Move " + dir}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                sceneRef.current?.move(dir, true);
              }}
              onLostPointerCapture={() => sceneRef.current?.move(dir, false)}
              onClick={(e) => {
                if (!e.detail) {
                  sceneRef.current?.move(dir as Move, true);
                  sceneRef.current?.move(dir, false);
                }
              }}
            >
              <Icon />
            </button>
          ))}
        </div>
      )}
      {walking && route ? (
        <TravelAction
          route={route}
          go={(stop) => {
            if (stop.blocked) return;
            arrival.current = stop;
            changeFloor(stop.floor);
          }}
        />
      ) : walking && door ? (
        door === "Step back" ? (
          <div className="doorAction" role="status">
            Step clear of the door
          </div>
        ) : (
          <button
            className="doorAction"
            aria-label={door}
            aria-keyshortcuts="E"
            onClick={() => sceneRef.current?.toggleDoor()}
          >
            {door === "Open door" ? <DoorOpen /> : <DoorClosed />}
            {door}
            <kbd aria-hidden="true">E</kbd>
          </button>
        )
      ) : (
        <div className="modelHint">
          {walking
            ? "Drag to look · WASD to move · Tap doors or press E"
            : "Drag to orbit · Pinch or scroll to zoom"}
        </div>
      )}
    </>
  );
}
