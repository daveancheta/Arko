"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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
} from "lucide-react";
import { levels, focus, resize, emptyPlan } from "./levels";
import { example } from "./plan";
import { furnished } from "./objects";
import { Editor } from "./editor";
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
const floors = {
  "Natural oak": "#e0b988",
  Concrete: "#c4c0b6",
  Walnut: "#9b6949",
};
const walls = {
  Chalk: "#fffdf6",
  Sand: "#e5d4bb",
  Sage: "#a7b9aa",
  Slate: "#69767b",
};
const sample = (): Project => ({
  title: "Garden House",
  plan: furnished(example()),
  width: 12,
  height: 3.05,
  finish: floors["Natural oak"],
  wall: walls.Chalk,
  roof: "Flat",
});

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
  const [project, setProject] = useState(sample);
  const [past, history] = useState<Project[]>([]);
  const [future, forward] = useState<Project[]>([]);
  const [menu, showMenu] = useState<"project" | "export" | null>(null);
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
    evening: false,
  });
  const api = useRef<SceneApi | null>(null);
  const { plan, width, height, finish, wall, roof } = project;
  const list = levels(project),
    active = project.active ?? 0;
  function newPlan() {
    replace(
      {
        ...sample(),
        height: 2.8,
        title: "Untitled plan",
        revision: (project.revision ?? 0) + 1,
        plan: emptyPlan(plan),
      },
      "Interior",
    );
  }
  function addFloor(copy: boolean) {
    const next = { ...list[active], plan: copy ? plan : emptyPlan(plan) };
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
          className="newPlan"
          onClick={newPlan}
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
          Floor plan
        </button>
        <button aria-pressed={tab === "model"} onClick={() => showTab("model")}>
          <Box />
          3D view
        </button>
      </div>
      <div className="workspace">
        <aside className="draft" ref={draft}>
          <div className="panelHeading">
            <h1>Floor plan</h1>
            <button className="adjust" onClick={() => showMenu("project")}>
              <Layers />
              {project.title === "Garden House" ? "Sample" : "Project"}
            </button>
            <button
              aria-label={fullPlan ? "Exit fullscreen" : "Fullscreen floor plan"}
              title={fullPlan ? "Exit fullscreen (Esc)" : "Fullscreen floor plan"}
              onClick={togglePlan}
            >
              {fullPlan ? <Minimize /> : <Maximize />}
              {fullPlan && "Exit fullscreen"}
            </button>
          </div>
          <div className="levelBar">
            <Layers />
            <select
              aria-label="Active floor"
              value={active}
              onChange={(e) =>
                setProject({ ...project, ...focus(list, +e.target.value) })
              }
            >
              {list.map((_, i) => (
                <option key={i} value={i}>
                  {i === 0 ? "Ground floor" : "Floor " + (i + 1)}
                </option>
              ))}
            </select>
            <button
              title="Add blank floor above the building"
              aria-label="Add floor"
              onClick={() => addFloor(false)}
            >
              <Plus />
              Floor
            </button>
            <button
              title="Duplicate this floor at the top"
              aria-label="Duplicate floor"
              onClick={() => addFloor(true)}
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
              plan.h
            }
            design={project}
            marker={options.view === "Walk" ? marker : null}
            relocate={(pos) => {
              api.current?.walkTo(pos);
              if (fullPlan) closeFullscreen();
              showTab("model");
            }}
            commit={(plan) => commit({ ...project, plan })}
            undo={past.length ? undo : undefined}
            redo={future.length ? redo : undefined}
          />
          <div className="dimensions">
            <label>
              <span>
                <MoveHorizontal />
                Plan width
              </span>
              <Measurement
                label="Plan width"
                value={width}
                max={Math.min(80, (120 * plan.w) / plan.h)}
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
              <span>Floor</span>
              {Object.entries(floors).map(([name, color]) => (
                <button
                  aria-label={name}
                  title={name}
                  key={name}
                  aria-pressed={color === finish}
                  style={{ backgroundColor: color }}
                  className={"swatch " + (name === "Concrete" ? "" : "wood")}
                  onClick={() => commit({ ...project, finish: color })}
                >
                  {color === finish && <Check />}
                </button>
              ))}
            </div>
            <div className="choice">
              <span>Walls</span>
              {Object.entries(walls).map(([name, color]) => (
                <button
                  aria-label={name}
                  title={name}
                  key={name}
                  aria-pressed={color === wall}
                  style={{ backgroundColor: color }}
                  className="swatch"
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
        </aside>
        <section className="scene" aria-label="3D preview" ref={scene}>
          <Viewer
            sceneRef={api}
            design={project}
            options={options}
            set={setOptions}
            onMarker={mark}
            expanded={expanded}
            expand={toggleScene}
          />
        </section>
      </div>
      {menu === "project" && (
        <Modal title="Project" close={() => showMenu(null)}>
          <button onClick={() => replace(sample(), "Exterior")}>
            <House />
            Open Garden House sample
          </button>
          <button onClick={newPlan}>
            <SquareDashed />
            New blank plan
          </button>
          <button
            onClick={() => {
              commit({
                ...project,
                plan: emptyPlan(plan),
              });
              showMenu(null);
            }}
          >
            <Layers />
            Clear current floor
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
            Only the image includes the landscape.
          </p>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </main>
  );
}
