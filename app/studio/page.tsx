"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowDownToLine,
  Plus,
  Copy,
  Trash2,
  FileBox,
  Box,
  Camera,
  ChevronDown,
  Layers,
  SquareDashed,
  Check,
  X,
  LoaderCircle,
  MoveHorizontal,
  MoveVertical,
  PanelLeft,
  Maximize,
  Minimize,
  House,
  Trees,
} from "lucide-react";
import { PlanPrompt } from "./plan-prompt";
import {
  copyStorey,
  floorName,
  levels,
  focus,
  resize,
  emptyPlan,
  lotGrid,
  expandLot,
} from "./levels";
import { example } from "./plan";
import { loftHouse } from "./loft";
import { courtyard } from "./courtyard";
import { clearYard } from "./yard";
import { furnished } from "./objects";
import { Editor } from "./editor";
import { defaultLighting } from "./lighting";
import { floors, floorSurface, walls, wallSurface } from "./floors";
import type { Design } from "./build";
import type { FileKind, Marker, Options, SceneApi } from "./scene";
import "./studio.css";

const Viewer = dynamic(() => import("./viewer"), {
  ssr: false,
  loading: () => (
    <div className="loading">
      <LoaderCircle className="spin" />
      Building your model…
    </div>
  ),
});
type Project = Design & { title: string; revision?: number };
const gardenHouse = (): Project => ({
  title: "Garden House",
  plan: furnished(example()),
  width: 12,
  height: 3.05,
  finish: floors["Natural oak"],
  wall: walls.Chalk,
  roof: "Flat",
});

function courtyardHouse(): Project {
  const garden = gardenHouse();
  return { ...garden, ...courtyard(garden) };
}

function Measurement({
  label,
  max,
  value,
  change,
}: {
  label: string;
  max: number;
  value: number;
  change: (n: number) => void;
}) {
  const [entry, write] = useState<string | null>(null);
  const valid = entry === null || (+entry >= 1 && +entry <= max);
  return (
    <div>
      <input
        aria-label={label}
        type="number"
        inputMode="decimal"
        step=".01"
        min="1"
        max={max}
        aria-invalid={!valid}
        value={entry ?? value}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") write(null);
        }}
        onBlur={() => {
          if (entry !== null && valid && value !== +entry)
            change(Math.round(+entry * 100) / 100);
          write(null);
        }}
      />
      m
    </div>
  );
}

function LotSize({
  current,
  apply,
}: {
  current?: [number, number];
  apply: (width: number, depth: number) => void;
}) {
  const [w, setW] = useState(String(current?.[0] ?? 12));
  const [d, setD] = useState(
    String(current ? Math.ceil((current[1] - 1e-8) * 1000) / 1000 : 9),
  );
  const [area, setArea] = useState<string | null>(null);
  const width = +w,
    depth = +d;
  const valid = [width, depth].every((n) => n >= 1 && n <= 400);
  const grid = valid ? lotGrid(width, depth) : null;
  const smaller = current && (width < current[0] || depth + 1e-8 < current[1]);
  const same =
    current && width === current[0] && Math.abs(depth - current[1]) < 0.001;
  function hectares(value: string) {
    setArea(value);
    const side =
      +value > 0 ? String(+Math.sqrt(+value * 10000).toFixed(6)) : "";
    setW(side);
    setD(side);
  }
  return (
    <form
      className="lotForm"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && !smaller && !same) apply(width, depth);
      }}
    >
      <label>
        Area (ha)
        <input
          type="number"
          step="any"
          inputMode="decimal"
          value={area ?? +((width * depth) / 10000).toFixed(6)}
          onChange={(e) => hectares(e.target.value)}
        />
      </label>
      <div className="lotPresets">
        {[0.1, 0.5, 1, 2].map((ha) => (
          <button key={ha} type="button" onClick={() => hectares(String(ha))}>
            {ha} ha
          </button>
        ))}
      </div>
      <p>
        Entering hectares makes a square lot. For a rectangle, set both sides
        below.
      </p>
      <div className="lotSides">
        <label>
          Width (m)
          <input
            type="number"
            step="any"
            inputMode="decimal"
            value={w}
            onChange={(e) => {
              setW(e.target.value);
              setArea(null);
            }}
          />
        </label>
        <label>
          Depth (m)
          <input
            type="number"
            step="any"
            inputMode="decimal"
            value={d}
            onChange={(e) => {
              setD(e.target.value);
              setArea(null);
            }}
          />
        </label>
      </div>
      <output aria-live="polite">
        {!grid
          ? "Each side must be 1–400 m (up to 16 ha)."
          : smaller
            ? "Keep both sides at least as large as the current lot."
            : (width * grid.h * grid.unit).toLocaleString("en-US", {
                maximumFractionDigits: 2,
              }) + " m²"}
      </output>
      {current && (
        <p>
          Adds land around every floor. Walls, openings and furniture keep their
          measurements.
        </p>
      )}
      <button className="primary" disabled={!valid || !!smaller || !!same}>
        {current ? "Expand lot" : "Create plan"}
      </button>
    </form>
  );
}

function Modal({
  close,
  title,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={close}
      className="menuDialog"
    >
      <div className="dialogHead">
        <h2 id="modal-title">{title}</h2>
        <button onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export default function Studio() {
  const [project, setProject] = useState(courtyardHouse);
  const [editingYard, setEditingYard] = useState(false);
  const [past, history] = useState<Project[]>([]);
  const [future, forward] = useState<Project[]>([]);
  const [menu, showMenu] = useState<
    "project" | "export" | "new" | "lot" | "prompt" | null
  >(null);
  const [brief, setBrief] = useState("");
  useEffect(() => {
    if (window.location.hash !== "#design") return;
    const frame = requestAnimationFrame(() => {
      setBrief(sessionStorage.getItem("arko-brief") ?? "");
      sessionStorage.removeItem("arko-brief");
      window.history.replaceState(null, "", window.location.pathname);
      showMenu("prompt");
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const [error, setError] = useState("");
  const [exporting, busy] = useState(false);
  const [marker, mark] = useState<Marker | null>(null);
  const [expanded, expand] = useState(false);
  const draft = useRef<HTMLElement>(null);
  const scene = useRef<HTMLElement>(null);
  const [fullPlan, setFullPlan] = useState(false);
  function closeFullscreen() {
    expand(false);
    setFullPlan(false);
    const active = document.fullscreenElement;
    if (active && (active === draft.current || active === scene.current))
      void document.exitFullscreen();
  }
  function toggleScene() {
    if (expanded) return closeFullscreen();
    expand(true);
    void scene.current?.requestFullscreen?.().catch(() => {});
  }
  function togglePlan() {
    if (fullPlan) return closeFullscreen();
    showTab("plan");
    setFullPlan(true);
    // Keep the viewport layout when native fullscreen is unavailable.
    void draft.current?.requestFullscreen?.().catch(() => {});
  }
  const [tab, showTab] = useState<"plan" | "model">("model");
  const [options, setOptions] = useState<Options>({
    view: "Exterior",
    setting: "Woodland",
    ...defaultLighting,
  });
  const api = useRef<SceneApi | null>(null);
  const { plan, width, height, finish, wall, roof } = project;
  const list = levels(project),
    active = project.active ?? 0;
  const depth = (width * plan.h) / plan.w;
  const outdoors = editingYard && active === 0;
  // Preview a lawn on entry. Switching workspaces alone should not create
  // a history entry or permanently change a building-only project.
  const design = useMemo(
    () =>
      outdoors && !project.plan.yard
        ? { ...project, plan: { ...project.plan, yard: [] } }
        : project,
    [project, outdoors],
  );
  function growLot(w: number, d: number) {
    commit({
      ...project,
      width: w,
      ...focus(expandLot(levels(design), width, w, d), active),
    });
    showMenu(null);
  }
  function newPlan(width: number, depth: number) {
    const { w, h } = lotGrid(width, depth);
    replace(
      {
        ...gardenHouse(),
        height: 2.8,
        title: "Untitled plan",
        revision: (project.revision ?? 0) + 1,
        width,
        plan: { w, h, pixels: new Uint8Array(w * h) },
      },
      "Interior",
    );
  }
  function changeFloor(index: number) {
    if (index) setEditingYard(false);
    setProject({ ...project, ...focus(list, index) });
  }
  function addFloor(mode: "blank" | "copy" | "shell") {
    const next = {
      ...list[active],
      plan:
        mode === "blank" ? emptyPlan(plan) : copyStorey(plan, mode === "shell"),
    };
    commit({ ...project, ...focus([...list, next], list.length) });
    setOptions({ ...options, view: "Interior" });
  }
  function commit(next: Project) {
    history((old) => [...old.slice(-24), project]);
    forward([]);
    setProject(next);
  }
  function undo() {
    if (!past.length) return;
    forward([project, ...future]);
    history(past.slice(0, -1));
    setProject(past[past.length - 1]);
  }
  function redo() {
    if (!future.length) return;
    history([...past, project]);
    setProject(future[0]);
    forward(future.slice(1));
  }
  function replace(next: Project, view: Options["view"]) {
    setEditingYard(!!next.plan.yard);
    commit(next);
    setOptions({ ...options, view });
    showMenu(null);
    if (view === "Interior" && !next.plan.pixels.includes(1)) {
      expand(false);
      showTab("plan");
    } else showTab("model");
  }
  async function download(format: FileKind) {
    if (!api.current) {
      setError("Wait for the preview to finish loading.");
      return;
    }
    busy(true);
    try {
      await api.current.save(format);
      showMenu(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Export failed. Try a different format.",
      );
    } finally {
      busy(false);
    }
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        closeFullscreen();
      }
    }
    function syncFullscreen() {
      expand(document.fullscreenElement === scene.current);
      setFullPlan(document.fullscreenElement === draft.current);
    }
    window.addEventListener("keydown", escape);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      window.removeEventListener("keydown", escape);
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, []);
  return (
    <main
      className="studio"
      data-expanded={expanded}
      data-tab={tab}
      data-full-plan={fullPlan}
    >
      <header>
        <Link href="/" className="brand">
          <Image src="/arko.svg" alt="" width={34} height={34} />
          Arko
        </Link>
        <button
          className="projectName"
          title="Project options"
          onClick={() => showMenu("project")}
        >
          <span>{project.title}</span>
          <ChevronDown />
        </button>
        <button
          className="openPrompt"
          aria-label="Edit floor plan with AI"
          onClick={() => {
            setBrief("");
            showMenu("prompt");
          }}
        >
          AI<span> edit</span>
        </button>
        <button
          className="newPlan"
          onClick={() => showMenu("new")}
          aria-label="New blank plan"
          title="New blank plan"
        >
          <Plus />
          <span>New plan</span>
        </button>
        <button
          className="primary"
          aria-label="Export"
          onClick={() => {
            showMenu("export");
            setError("");
          }}
        >
          <ArrowDownToLine />
          Export
        </button>
      </header>
      <div className="mobileTabs">
        <button aria-pressed={tab === "plan"} onClick={() => showTab("plan")}>
          <PanelLeft />
          {outdoors ? "Site plan" : "Floor plan"}
        </button>
        <button aria-pressed={tab === "model"} onClick={() => showTab("model")}>
          <Box />
          3D view
        </button>
      </div>
      <div className="workspace">
        <aside className="draft" ref={draft}>
          <div className="panelHeading">
            <h1>{outdoors ? "Site plan" : "Floor plan"}</h1>
            <button className="adjust" onClick={() => showMenu("project")}>
              <Layers />
              {project.title === "Untitled plan" ? "Project" : "Samples"}
            </button>
            <button
              aria-label={
                fullPlan ? "Exit fullscreen" : "Fullscreen floor plan"
              }
              title={
                fullPlan ? "Exit fullscreen (Esc)" : "Fullscreen floor plan"
              }
              onClick={togglePlan}
            >
              {fullPlan ? <Minimize /> : <Maximize />}
              {fullPlan && "Exit fullscreen"}
            </button>
          </div>
          <div
            className="workspaces"
            role="group"
            aria-label="Design workspace"
          >
            <button
              aria-pressed={!outdoors}
              onClick={() => setEditingYard(false)}
            >
              <House /> Building
            </button>
            <button
              aria-pressed={outdoors}
              onClick={() => {
                if (outdoors) return;
                if (active) changeFloor(0);
                setEditingYard(true);
                setOptions({ ...options, view: "Exterior" });
              }}
            >
              <Trees /> Outdoors
            </button>
          </div>
          {outdoors ? (
            <div className="siteSize">
              <button
                onClick={() => showMenu("lot")}
                title="Set lot dimensions or hectares"
              >
                <SquareDashed /> Lot size{" "}
                <span>
                  {+width.toFixed(2)} × {+depth.toFixed(2)} m
                </span>
              </button>
              {width <= 392 && depth <= 392 && (
                <button
                  onClick={() => growLot(width + 8, depth + 8)}
                  title="Add 4 metres on all sides without scaling the building"
                >
                  <Plus /> 4 m border
                </button>
              )}
            </div>
          ) : (
            <div className="levelBar">
              <Layers />
              <select
                aria-label="Active floor"
                value={active}
                onChange={(e) => changeFloor(+e.target.value)}
              >
                {list.map((_, i) => (
                  <option key={i} value={i}>
                    {floorName(i)}
                  </option>
                ))}
              </select>
              <button
                title="Add blank floor above the building"
                aria-label="Add floor"
                onClick={() => addFloor("blank")}
              >
                <Plus />
                Floor
              </button>
              <button
                title="Copy floor without repeating stairs, ladders or elevators"
                aria-label="Duplicate floor"
                onClick={() => addFloor("copy")}
              >
                <Copy />
              </button>
              <button
                title="Remove floor"
                aria-label="Remove floor"
                disabled={list.length === 1}
                onClick={() =>
                  commit({
                    ...project,
                    ...focus(
                      list.filter((_, i) => i !== active),
                      Math.max(0, active - 1),
                    ),
                  })
                }
              >
                <Trash2 />
              </button>
            </div>
          )}
          <Editor
            key={
              (project.revision ?? 0) +
              "-" +
              active +
              "-" +
              project.title +
              "-" +
              plan.w +
              "-" +
              plan.h +
              "-" +
              outdoors
            }
            outdoors={outdoors}
            design={design}
            buildAbove={() => addFloor("shell")}
            marker={options.view === "Walk" ? marker : null}
            relocate={(pos) => {
              api.current?.relocate(pos);
              if (fullPlan) closeFullscreen();
              showTab("model");
            }}
            commit={(plan, revealInterior) => {
              commit({ ...project, plan });
              if (revealInterior) {
                setOptions({ ...options, view: "Interior" });
                if (!fullPlan) showTab("model");
              }
            }}
            undo={past.length ? undo : undefined}
            redo={future.length ? redo : undefined}
          />
          {!outdoors && (
            <>
              <button className="lotSize" onClick={() => showMenu("lot")}>
                <SquareDashed /> Lot size
                <span>
                  {+width.toFixed(2)} × {+depth.toFixed(2)} m ·{" "}
                  {+((width * depth) / 10000).toFixed(6)} ha
                </span>
              </button>
              <div className="dimensions">
                <label title="Scales rooms and furniture together. Use Lot size to add empty land.">
                  <span>
                    <MoveHorizontal />
                    Scale width
                  </span>
                  <Measurement
                    label="Plan width"
                    value={+width.toFixed(3)}
                    max={Math.min(400, (400 * plan.w) / plan.h)}
                    change={(n) =>
                      commit({
                        ...project,
                        width: n,
                        ...focus(resize(list, n / width), active),
                      })
                    }
                  />
                </label>
                <label>
                  <span>
                    <MoveVertical />
                    Wall height
                  </span>
                  <Measurement
                    label="Wall height"
                    value={height}
                    max={6}
                    change={(n) => commit({ ...project, height: n })}
                  />
                </label>
              </div>
              <div className="finishes">
                <div className="choice">
                  <span>
                    Floor
                    <small>
                      {
                        Object.entries(floors).find(
                          ([, color]) => color === finish,
                        )?.[0]
                      }
                    </small>
                  </span>
                  {Object.entries(floors).map(([name, color]) => (
                    <button
                      aria-label={name}
                      title={name}
                      key={name}
                      aria-pressed={color === finish}
                      style={{ backgroundColor: color }}
                      className={"swatch " + floorSurface(color)}
                      onClick={() => commit({ ...project, finish: color })}
                    >
                      {color === finish && <Check />}
                    </button>
                  ))}
                </div>
                <div className="choice">
                  <span>
                    Walls
                    <small>
                      {
                        Object.entries(walls).find(
                          ([, color]) => color === wall,
                        )?.[0]
                      }
                    </small>
                  </span>
                  {Object.entries(walls).map(([name, color]) => (
                    <button
                      aria-label={name}
                      title={name}
                      key={name}
                      aria-pressed={color === wall}
                      style={{ backgroundColor: color }}
                      className={"swatch " + wallSurface(color)}
                      onClick={() => commit({ ...project, wall: color })}
                    >
                      {color === wall && <Check />}
                    </button>
                  ))}
                </div>
                <div className="choice">
                  <span>Roof</span>
                  <div className="roof">
                    {(["Flat", "Gable"] as const).map((type) => (
                      <button
                        key={type}
                        aria-pressed={roof === type}
                        onClick={() => {
                          commit({ ...project, roof: type });
                          setOptions({ ...options, view: "Exterior" });
                        }}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </aside>
        <section className="scene" aria-label="3D preview" ref={scene}>
          <Viewer
            sceneRef={api}
            design={design}
            options={options}
            set={setOptions}
            onMarker={mark}
            changeFloor={changeFloor}
            expanded={expanded}
            expand={toggleScene}
          />
        </section>
      </div>
      {menu === "prompt" && (
        <PlanPrompt
          input={{
            plan,
            width,
            height,
            below: list[active - 1]?.plan,
            multiple: list.length > 1,
          }}
          initial={brief}
          floor={floorName(active)}
          close={() => showMenu(null)}
          apply={(next) => {
            commit({
              ...project,
              plan: next,
              revision: (project.revision ?? 0) + 1,
            });
            showMenu(null);
            showTab("plan");
            setOptions({ ...options, view: "Interior" });
          }}
        />
      )}
      {menu === "new" && (
        <Modal title="New plan" close={() => showMenu(null)}>
          <LotSize apply={newPlan} />
        </Modal>
      )}
      {menu === "lot" && (
        <Modal title="Lot size" close={() => showMenu(null)}>
          <LotSize current={[width, depth]} apply={growLot} />
        </Modal>
      )}
      {menu === "project" && (
        <Modal title="Project" close={() => showMenu(null)}>
          <button onClick={() => replace(gardenHouse(), "Exterior")}>
            <House />
            Open Garden House sample
          </button>
          <button onClick={() => replace(courtyardHouse(), "Exterior")}>
            <Trees />
            Open Courtyard House sample
            <strong>Outdoors</strong>
          </button>
          <button onClick={() => replace(loftHouse(), "Interior")}>
            <Layers />
            Open Loft House sample
            <strong>3 floors</strong>
          </button>
          <button onClick={() => showMenu("new")}>
            <SquareDashed />
            New blank plan
          </button>
          <button onClick={() => showMenu("lot")}>
            <SquareDashed />
            Expand lot
          </button>
          <button
            onClick={() => {
              commit({
                ...project,
                revision: (project.revision ?? 0) + 1,
                plan: outdoors ? clearYard(plan) : emptyPlan(plan),
              });
              showMenu(null);
            }}
          >
            {outdoors ? <Trees /> : <Layers />}
            {outdoors ? "Clear outdoor design" : "Clear current floor"}
          </button>
          <p>
            Edits stay in this tab until you reload. You can undo changes using
            the plan toolbar.
          </p>
        </Modal>
      )}
      {menu === "export" && (
        <Modal title="Export" close={() => showMenu(null)}>
          {(
            [
              ["GLB", FileBox, "3D model with materials"],
              ["OBJ", Box, "Geometry in metres"],
              ["PNG", Camera, "Current view with background"],
            ] as const
          ).map(([format, Icon, text]) => (
            <button
              key={format}
              disabled={exporting}
              onClick={() => download(format)}
            >
              <Icon />
              {text}
              <strong>{format}</strong>
            </button>
          ))}
          <p>
            {options.view === "Interior"
              ? "Interior exports include the active floor with an open top."
              : options.view === "Exterior"
                ? "Model exports include all floors and the roof."
                : "Walk exports include the active floor."}{" "}
            {design.plan.yard || design.others?.[0]?.plan.yard
              ? "Outdoor designs are included with the ground floor. "
              : ""}
            Only the image includes the background scenery.
          </p>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </main>
  );
}
