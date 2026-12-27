"use client";
import { useState, useRef, useMemo, useEffect, type PointerEvent } from "react";
import {
  X,
  Crop,
  RotateCw,
  RotateCcw,
  Scan,
  Scaling,
  ChevronLeft,
  ChevronRight,
  Ruler,
  ArrowRight,
  LoaderCircle,
} from "lucide-react";
import {
  readSheet,
  estimateTilt,
  trim,
  extract,
  prepare,
  defaults,
  type Sheet,
  type Original,
  type Adjustments,
} from "./sheet";
import { detect, joinFaces, solids, type Plan, type Rect } from "./plan";
import { recognize, bounds } from "./objects";

type Props = {
  reimport: boolean;
  original: Original;
  initialWidth: number;
  onClose: () => void;
  apply: (plan: Plan, width: number, original: Original) => void;
};
type Point = [number, number];

export default function Importer(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(props.original.adjust.page);
  const [loaded, setLoaded] = useState<{
    page: number;
    sheet?: Sheet;
    error?: string;
  }>();
  const file = props.original.file;
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    let active = true;
    readSheet(file, page)
      .then((sheet) => {
        if (active) setLoaded({ page, sheet });
      })
      .catch((err) => {
        if (active)
          setLoaded({
            page,
            error: err.message || "Unable to load this plan.",
          });
      });
    return () => {
      active = false;
    };
  }, [file, page]);
  return (
    <dialog
      className="importer"
      ref={dialog}
      aria-labelledby="adjust-title"
      onCancel={props.onClose}
    >
      <div className="dialogHead">
        <div>
          <h2 id="adjust-title">Adjust floor plan</h2>
          <p>{file.name}</p>
        </div>
        {loaded?.sheet && loaded.sheet.pages > 1 && (
          <div className="pagination">
            <button
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </button>
            {page} / {loaded.sheet.pages}
            <button
              aria-label="Next page"
              disabled={page >= loaded.sheet.pages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
        <button aria-label="Close import" onClick={props.onClose}>
          <X />
        </button>
      </div>
      {loaded?.page !== page ? (
        <p className="loadSheet">
          <LoaderCircle className="spin" />
          Reading on this device…
        </p>
      ) : loaded.sheet ? (
        <Adjust key={page} {...props} page={page} sheet={loaded.sheet} />
      ) : (
        <p role="alert" className="loadSheet">
          {loaded.error}
        </p>
      )}
    </dialog>
  );
}

function Adjust({
  reimport,
  original,
  initialWidth,
  onClose,
  apply,
  sheet,
  page,
}: Props & { sheet: Sheet; page: number }) {
  const [settings, set] = useState<Adjustments>(
    page === original.adjust.page ? original.adjust : { ...defaults, page },
  );
  const [width, setWidth] = useState(String(initialWidth));
  const [known, setKnown] = useState("3");
  const [tool, choose] = useState<"preview" | "crop" | "measure">("preview");
  const [line, setLine] = useState<[Point, Point] | null>(null);
  const [alignment, notify] = useState("");
  const [show, setShow] = useState(true);
  const anchor = useRef<Point | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const {
    rotation,
    tilt,
    inverted,
    crop,
    threshold,
    thickness,
    objects,
    join,
  } = settings;
  const drawing = useMemo(
    () => prepare(sheet.image, rotation, tilt, inverted),
    [sheet, rotation, tilt, inverted],
  );
  const data = useMemo(() => extract(drawing, crop), [drawing, crop]);
  const invalid = +width < 1 || +width > 80 || !Number.isFinite(+width);
  const size = invalid ? initialWidth : +width;
  const plan = useMemo(() => {
    const raw = detect(data, threshold, thickness);
    const walls = join ? joinFaces(raw, size) : raw;
    return objects ? recognize(walls, size, threshold) : walls;
  }, [data, threshold, thickness, objects, size, join]);
  const ratio = data.height / data.width;
  const distorted = ratio > 6 || ratio < 1 / 6 || ratio * size > 120;
  const length = line
    ? Math.hypot(line[1][0] - line[0][0], (line[1][1] - line[0][1]) * ratio)
    : 0;
  const scaled = length > 0 ? +known / length : 0;
  const validScale = scaled >= 1 && scaled <= 80 && Number.isFinite(scaled);
  function patch(update: Partial<Adjustments>) {
    set((prev) => ({ ...prev, ...update }));
  }
  function rotate(delta: number) {
    patch({ rotation: (rotation + delta + 4) % 4, crop: defaults.crop });
    choose("preview");
    setLine(null);
  }
  function select(t: typeof tool) {
    setLine(null);
    choose(t === tool ? "preview" : t);
  }
  const wallCount = plan.pixels.reduce((a, b) => a + b, 0);
  useEffect(() => {
    const c = canvas.current!,
      ctx = c.getContext("2d")!;
    const cropping = tool === "crop";
    const image = cropping ? drawing : data;
    const factor = cropping ? 1000 / Math.max(image.width, image.height) : 1;
    c.width = Math.round(image.width * factor);
    c.height = Math.round(image.height * factor);
    const w = c.width,
      h = c.height;
    if (cropping) {
      ctx.drawImage(drawing, 0, 0, w, h);
      const [x, y, s, d] = line ? selection(line) : crop;
      ctx.fillStyle = "#142d2970";
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.rect(x * w, y * h, s * w, d * h);
      ctx.fill("evenodd");
      ctx.strokeStyle = "#12a984";
      ctx.lineWidth = 3;
      ctx.strokeRect(x * w, y * h, s * w, d * h);
    } else {
      ctx.putImageData(data, 0, 0);
      if (show && tool === "preview") {
        ctx.fillStyle = "#ffffff98";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#135a4a";
        for (const rect of solids(plan)) ctx.fillRect(...rect);
        for (const o of plan.items ?? []) {
          const r = bounds(o, size / plan.w);
          ctx.fillStyle = "#eeb074bd";
          ctx.fillRect(...r);
          ctx.strokeStyle = "#a45c2e";
          ctx.strokeRect(...r);
        }
      }
      if (line && tool === "measure") {
        ctx.strokeStyle = "#bf4b12";
        ctx.fillStyle = "#bf4b12";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(line[0][0] * w, line[0][1] * h);
        ctx.lineTo(line[1][0] * w, line[1][1] * h);
        ctx.stroke();
        for (const [x, y] of line) {
          ctx.beginPath();
          ctx.arc(x * w, y * h, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }, [drawing, crop, tool, data, line, show, plan, size]);
  function point(e: PointerEvent<HTMLCanvasElement>): Point {
    const box = e.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return [
      clamp((e.clientX - box.left) / box.width),
      clamp((e.clientY - box.top) / box.height),
    ];
  }
  function selection([a, b]: [Point, Point]): Rect {
    return [
      Math.min(a[0], b[0]),
      Math.min(a[1], b[1]),
      Math.abs(a[0] - b[0]),
      Math.abs(a[1] - b[1]),
    ];
  }
  return (
    <>
      <div className="sheetLayout">
        <section className="sheetPane">
          <div className="cropTools">
            <button
              title="Rotate left"
              aria-label="Rotate left"
              onClick={() => rotate(-1)}
            >
              <RotateCcw />
            </button>
            <button
              title="Rotate right"
              aria-label="Rotate right"
              onClick={() => rotate(1)}
            >
              <RotateCw />
            </button>
            <button
              aria-pressed={tool === "crop"}
              onClick={() => select("crop")}
            >
              <Crop />
              Crop
            </button>
            <button
              onClick={() => {
                patch({ crop: trim(drawing, threshold) });
                choose("preview");
                setLine(null);
              }}
            >
              <Scan />
              Auto trim
            </button>
            <button
              aria-pressed={tool === "measure"}
              onClick={() => select("measure")}
            >
              <Ruler />
              Measure
            </button>
            <button
              title="Reset crop and rotation"
              aria-label="Reset crop and rotation"
              onClick={() => {
                patch({ crop: defaults.crop, rotation: 0, tilt: 0 });
                choose("preview");
                setLine(null);
              }}
            >
              <Scaling />
            </button>
          </div>
          <div className="sheetPaper">
            <canvas
              ref={canvas}
              aria-label="Plan adjustment preview"
              data-tool={tool}
              onPointerDown={(e) => {
                if (tool === "preview" || !e.isPrimary) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                anchor.current = point(e);
                setLine([anchor.current, anchor.current]);
              }}
              onPointerMove={(e) => {
                if (e.isPrimary && anchor.current)
                  setLine([anchor.current, point(e)]);
              }}
              onLostPointerCapture={() => {
                anchor.current = null;
              }}
              onPointerUp={(e) => {
                if (!anchor.current || !e.isPrimary) return;
                const segment: [Point, Point] = [anchor.current, point(e)];
                anchor.current = null;
                if (tool === "crop") {
                  const area = selection(segment);
                  if (area[2] > 0.04 && area[3] > 0.04) {
                    patch({ crop: area });
                    choose("preview");
                  }
                  setLine(null);
                } else setLine(segment);
              }}
            />
          </div>
          <div className="sheetHint">
            {tool === "crop" ? (
              "Drag a rectangle around the building. Leave out dimensions and page borders."
            ) : tool === "measure" ? (
              "Drag between two points a known distance apart."
            ) : show ? (
              <>
                <span className="dot walls" />
                Walls <span className="dot objects" />
                {plan.items?.length ?? 0} objects{" "}
                <button onClick={() => setShow(false)}>See original</button>
              </>
            ) : (
              <button onClick={() => setShow(true)}>Show detection</button>
            )}
          </div>
        </section>
        <section className="adjustments">
          {tool === "measure" ? (
            <>
              <label>
                Line length (m)
                <input
                  type="number"
                  step=".01"
                  min=".01"
                  value={known}
                  onChange={(e) => setKnown(e.target.value)}
                />
              </label>
              <button
                className="soft"
                disabled={!validScale}
                onClick={() => {
                  setWidth(scaled.toFixed(2));
                  choose("preview");
                  setLine(null);
                }}
              >
                {validScale
                  ? "Set width to " + scaled.toFixed(2) + " m"
                  : "Draw a line to set scale"}
              </button>
            </>
          ) : (
            <label>
              Drawing width (m)
              <input
                type="number"
                step=".01"
                min="1"
                max="80"
                value={width}
                onChange={(e) => setWidth(e.target.value)}
              />
            </label>
          )}
          <div className="alignSettings">
            <div>
              <label htmlFor="tilt">
                Straighten <output>{tilt}°</output>
              </label>
              <button
                type="button"
                onClick={() => {
                  const degrees = estimateTilt(data, threshold);
                  const result = Math.max(
                    -12,
                    Math.min(12, Math.round((tilt + degrees) * 10) / 10),
                  );
                  notify(
                    result === tilt
                      ? "No further correction found."
                      : "Aligned to the strongest wall edges.",
                  );
                  patch({ tilt: result });
                  choose("preview");
                  setLine(null);
                }}
              >
                Auto align
              </button>
            </div>
            <input
              type="range"
              id="tilt"
              min="-12"
              max="12"
              step=".1"
              value={tilt}
              onChange={(e) => {
                notify("");
                patch({ tilt: +e.target.value });
                setLine(null);
              }}
            />
            {alignment && <p role="status">{alignment}</p>}
          </div>
          <label>
            Ink threshold <output>{threshold}</output>
            <input
              type="range"
              min="25"
              max="250"
              value={threshold}
              onChange={(e) => patch({ threshold: +e.target.value })}
            />
          </label>
          <label>
            Minimum wall stroke <output>{thickness} px</output>
            <input
              type="range"
              min="1"
              max="10"
              value={thickness}
              onChange={(e) => patch({ thickness: +e.target.value })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={inverted}
              onChange={(e) => patch({ inverted: e.target.checked })}
            />
            Invert dark background
          </label>
          <label>
            <input
              type="checkbox"
              checked={objects}
              onChange={(e) => patch({ objects: e.target.checked })}
            />
            Suggest objects & openings
          </label>
          <label title="Fill gaps up to 30 cm between parallel wall faces">
            <input
              type="checkbox"
              checked={join}
              onChange={(e) => patch({ join: e.target.checked })}
            />
            Join double-line walls
          </label>
          <p role="status">
            {invalid
              ? "Choose a width between 1 and 80 m."
              : distorted
                ? "Crop closer to the building. Maximum depth is 120 m and aspect ratio is 6:1."
                : !wallCount
                  ? "No walls found. Adjust the threshold or trace the plan after import."
                  : wallCount > plan.w * plan.h * 0.55
                    ? "Heavy coverage. Try inverting the image or reducing the threshold."
                    : "Check the overlay before importing. Thicker strokes filter out furniture and annotations."}
          </p>
        </section>
      </div>
      <div className="dialogFoot">
        <p>
          {reimport
            ? "Re-importing replaces edits. Undo restores them."
            : "The bottom edge faces the street."}
        </p>
        <button onClick={onClose}>Cancel</button>
        <button
          className="primary"
          disabled={invalid || distorted || tool !== "preview"}
          onClick={() =>
            apply(plan, size, { file: original.file, adjust: settings })
          }
        >
          Import plan <ArrowRight />
        </button>
      </div>
    </>
  );
}
