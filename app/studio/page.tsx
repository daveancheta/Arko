"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowUpFromLine,
  ArrowDownToLine,
  FileBox,
  Box,
  Camera,
  ChevronDown,
  SlidersHorizontal,
  Layers,
  SquareDashed,
  Check,
  X,
  LoaderCircle,
  MoveHorizontal,
  MoveVertical,
  PanelLeft,
  House,
} from "lucide-react";
import { example } from "./plan";
import { furnished } from "./objects";
import { defaults, type Original } from "./sheet";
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
const Importer = dynamic(() => import("./importer"), {
  ssr: false,
  loading: () => (
    <div className="loading">
      <LoaderCircle className="spin" />
      Opening drawing…
    </div>
  ),
});
type Project = Design & { original?: Original; title: string };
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
  height: 2.8,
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
  const [pending, open] = useState<Original | null>(null);
  const [menu, showMenu] = useState<"project" | "export" | null>(null);
  const [error, setError] = useState("");
  const [exporting, busy] = useState(false);
  const [marker, mark] = useState<Marker | null>(null);
  const [expanded, expand] = useState(false);
  const [tab, showTab] = useState<"plan" | "model">("model");
  const [options, setOptions] = useState<Options>({
    view: "Exterior",
    setting: "Neighborhood",
    evening: false,
  });
  const api = useRef<SceneApi | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);
  const { plan, width, height, finish, wall, roof, original } = project;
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
    open(null);
    if (view === "Interior" && !next.plan.pixels.includes(1)) {
      expand(false);
      showTab("plan");
    } else showTab("model");
  }
  function read(file: File | undefined) {
    if (file) {
      setError("");
      open({ file, adjust: defaults });
    }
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
      if (e.key === "Escape" && !document.querySelector("dialog[open]"))
        expand(false);
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  return (
    <main
      className="studio"
      data-expanded={expanded}
      data-tab={tab}
      onDragEnter={(e) => {
        if (!menu && !pending && e.dataTransfer.types.includes("Files"))
          setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDropping(false);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDropping(false);
        if (!pending && !menu) read(e.dataTransfer.files[0]);
      }}
    >
      {dropping && (
        <div className="dropArea">
          <strong>Drop a floor plan to preview</strong>PNG, JPEG, WebP or PDF up
          to 25 MB
        </div>
      )}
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
        <input
          ref={file}
          hidden
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
          onChange={(e) => {
            read(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          className="upload"
          aria-label="Upload floor plan"
          title="Upload a PNG, JPEG, WebP or PDF"
          onClick={() => file.current?.click()}
        >
          <ArrowUpFromLine />
          Upload<span> plan</span>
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
        <aside className="draft">
          <div className="panelHeading">
            <h1>Floor plan</h1>
            {original ? (
              <button className="adjust" onClick={() => open(original)}>
                <SlidersHorizontal />
                Adjust import
              </button>
            ) : (
              <button className="adjust" onClick={() => showMenu("project")}>
                <Layers />
                {project.title === "Garden House" ? "Sample" : "Project"}
              </button>
            )}
          </div>
          <Editor
            key={project.title + "-" + plan.w + "-" + plan.h}
            design={project}
            marker={options.view === "Walk" ? marker : null}
            relocate={(pos) => {
              api.current?.walkTo(pos);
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
                    plan: {
                      ...plan,
                      items: plan.items?.map((o) => ({
                        ...o,
                        scale: (o.scale * n) / width,
                      })),
                    },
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
        <section className="scene" aria-label="3D preview">
          <Viewer
            sceneRef={api}
            design={project}
            options={options}
            set={setOptions}
            onMarker={mark}
            expanded={expanded}
            expand={() => expand(!expanded)}
          />
        </section>
      </div>
      {pending && (
        <Importer
          original={pending}
          reimport={pending.file === original?.file}
          initialWidth={width}
          onClose={() => open(null)}
          apply={(plan, width, original) =>
            replace(
              {
                ...project,
                title:
                  original.file.name.replace(/\.[^.]+$/, "") || "Imported plan",
                original,
                plan,
                width,
              },
              "Interior",
            )
          }
        />
      )}
      {menu === "project" && (
        <Modal title="Project" close={() => showMenu(null)}>
          <button onClick={() => replace(sample(), "Exterior")}>
            <House />
            Open Garden House sample
          </button>
          <button
            onClick={() => {
              const p = sample();
              replace(
                {
                  ...p,
                  title: "Untitled plan",
                  plan: { w: 400, h: 300, pixels: new Uint8Array(120000) },
                },
                "Interior",
              );
            }}
          >
            <SquareDashed />
            New blank plan
          </button>
          <button
            onClick={() => {
              commit({
                ...project,
                plan: {
                  ...plan,
                  items: [],
                  pixels: new Uint8Array(plan.w * plan.h),
                },
              });
              showMenu(null);
            }}
          >
            <Layers />
            Clear walls and objects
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
              ? "Interior exports have an open top."
              : "Model exports include the roof."}{" "}
            Only the image includes the landscape.
          </p>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </main>
  );
}
