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
  Sunset,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Scan,
} from "lucide-react";
import type { Design } from "./build";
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
  expanded: boolean;
  expand: () => void;
};

export default function Viewer({
  design,
  options,
  set,
  sceneRef,
  onMarker,
  expanded,
  expand,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [message, status] = useState("");
  const [basic, setBasic] = useState(false);
  const { view, setting, evening } = options;
  const walking = view === "Walk";
  useEffect(() => {
    const scene = createScene(host.current!, onMarker);
    sceneRef.current = scene;
    return () => {
      sceneRef.current = null;
      scene.dispose();
    };
  }, [sceneRef, onMarker]);
  useEffect(() => {
    const info = sceneRef.current?.update(design, options);
    const frame = requestAnimationFrame(() => {
      setBasic(!info?.webgl);
      status(
        !info?.webgl
          ? "Basic preview · Enable WebGL for landscaping"
          : info.warning
            ? info.warning
            : !info.hasWalls
              ? "Draw a wall to start building"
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
          {setting}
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
        {setting !== "Studio" && (
          <button
            aria-pressed={evening}
            aria-label="Sunset lighting"
            title={evening ? "Use daylight" : "Use sunset light"}
            onClick={() => set({ ...options, evening: !evening })}
          >
            {evening ? <Sunset /> : <Sun />}
          </button>
        )}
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
      <div className="modelHint">
        {walking
          ? "Drag to look · WASD to move · Tap the plan to relocate"
          : "Drag to orbit · Pinch or scroll to zoom"}
      </div>
    </>
  );
}
