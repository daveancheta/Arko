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
  ScanLine,
  CircleAlert,
} from "lucide-react";
import {
  readSheet,
  trim,
  extract,
  prepare,
  defaults,
  type Sheet,
  type Original,
  type Adjustments,
} from "./sheet";
import { solids, type Plan, type Rect } from "./plan";
import { survey, roomTypes } from "./survey";
import { useLabels } from "./labels";
import { bounds, isWindow, sizes, opening, type Kind } from "./objects";
import { inspectPaper } from "./scan";
import { useReading } from "./use-reading";
import type { Reading } from "./analysis";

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
    settings?: Adjustments;
    error?: string;
  }>();
  const { original, reimport } = props;
  const file = original.file;
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    let active = true;
    readSheet(file, page)
      .then((sheet) => {
        if (!active) return;
        const settings =
          reimport && page === original.adjust.page
            ? original.adjust
            : {
                ...defaults,
                page,
                ...inspectPaper(extract(sheet.image, defaults.crop)),
              };
        setLoaded({ page, sheet, settings });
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
  }, [file, page, reimport, original]);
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
      ) : loaded.sheet && loaded.settings ? (
        <Adjust
          key={page}
          {...props}
          initial={loaded.settings}
          sheet={loaded.sheet}
        />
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
  initial,
}: Props & { sheet: Sheet; initial: Adjustments }) {
  const [settings, set] = useState(initial);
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
    repair,
    automatic,
  } = settings;
  const drawing = useMemo(
    () => prepare(sheet.image, rotation, tilt, inverted),
    [sheet, rotation, tilt, inverted],
  );
  const data = useMemo(() => extract(drawing, crop), [drawing, crop]);
  const invalid = +width < 1 || +width > 80 || !Number.isFinite(+width);
  const size = invalid ? initialWidth : +width;
  const request = useMemo(
    () => ({
      image: data,
      metres: size,
      options: { automatic, threshold, thickness, objects, join, repair },
    }),
    [data, size, automatic, threshold, thickness, objects, join, repair],
  );
  const [trial, tryCrop] = useState<Adjustments>();
  const { reading, failed, progress } = useReading(request, (result) => {
    // A second read uses the full-resolution source, never a scaled-up
    // preview. Only fit a fresh upload and only before the user changes it.
    if (
      tool !== "preview" ||
      width !== String(initialWidth) ||
      initial === original.adjust
    )
      return true;
    const fit = result.fit;
    if (
      settings === initial &&
      !result.issue &&
      fit &&
      fit[2] * fit[3] < 0.54 &&
      Math.min(fit[2], fit[3]) > 0.28
    ) {
      const next = { ...initial, crop: fit, fitted: true };
      tryCrop(next);
      set(next);
      return false;
    }
    // Don't trade a good overview for an uncertain close-up.
    if (settings === trial && result.issue) {
      set({ ...initial });
      return false;
    }
    return true;
  });
  const [ocr, enable] = useState(true);
  const [details, display] = useState(true);
  const [edited, revise] = useState<{ base: Plan; plan: Plan }>();
  const [review, index] = useState(0);
  const blank =
    reading?.issue === "dense" ||
    reading?.issue === "empty" ||
    reading?.issue === "unclear";
  const scanText = ocr && automatic && !!reading && !blank;
  const labels = useLabels(drawing, crop, scanText);
  const recognizing = scanText && !labels;
  const base = useMemo(
    () =>
      reading && !blank
        ? survey(
            reading.plan,
            size,
            ocr && automatic ? (labels?.words ?? []) : [],
            objects,
          )
        : reading?.plan,
    [reading, size, ocr, automatic, labels, objects, blank],
  );
  const plan = base && edited?.base === base ? edited.plan : base;
  const rooms = plan?.survey?.rooms ?? [];
  const picks = plan?.items ?? [];
  const entries = [...rooms.map((r) => r.name), ...picks.map((o) => o.kind)];
  const score = (i: number) =>
    i < rooms.length
      ? rooms[i].confidence
      : (picks[i - rooms.length].confidence ?? 0);
  const current = Math.min(review, entries.length - 1);
  const busy = (!reading && !failed) || recognizing;
  // Inversion is an aid to detection. The original view and tracing fallback
  // preserve the uploaded colours, in the same coordinate system as the mask.
  const reference = useMemo(
    () =>
      inverted && (blank || !show)
        ? extract(prepare(sheet.image, rotation, tilt, false), crop)
        : data,
    [inverted, blank, show, sheet, rotation, tilt, crop, data],
  );
  const ratio = data.height / data.width;
  const distorted = ratio > 6 || ratio < 1 / 6 || ratio * size > 120;
  const length = line
    ? Math.hypot(line[1][0] - line[0][0], (line[1][1] - line[0][1]) * ratio)
    : 0;
  const scaled = length > 0 ? +known / length : 0;
  const validScale = scaled >= 1 && scaled <= 80 && Number.isFinite(scaled);
  function patch(update: Partial<Adjustments>) {
    set((prev) => ({
      ...prev,
      ...update,
      fitted: update.crop ? false : prev.fitted,
    }));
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
      ctx.putImageData(tool === "preview" ? reference : data, 0, 0);
      if (show && !blank && tool === "preview" && plan && reading) {
        ctx.fillStyle = "#ffffff98";
        ctx.fillRect(0, 0, w, h);
        if (details) roomsForPreview(ctx, plan);
        ctx.fillStyle = "#135a4a";
        for (const rect of solids(plan)) ctx.fillRect(...rect);
        ctx.fillStyle = "#2777c7";
        for (const [x, y, a, b] of reading.repairs)
          ctx.fillRect(x - 1, y - 1, a + 2, b + 2);
        for (const o of plan.items ?? []) {
          const r = bounds(o, size / plan.w);
          ctx.fillStyle = "#eeb074bd";
          ctx.fillRect(...r);
          ctx.strokeStyle = "#a45c2e";
          ctx.strokeRect(...r);
          if (details && o.kind === "Door" && o.swing && o.hinge) {
            const radius = Math.max(r[2], r[3]);
            ctx.beginPath();
            for (let i = 0; i <= 24; i++) {
              const angle = (i * Math.PI) / 48,
                u = o.hinge * radius * (0.5 - Math.cos(angle)),
                v = o.hinge * Math.sign(o.swing) * radius * Math.sin(angle);
              ctx.lineTo(
                o.x + (o.turn % 2 ? v : u),
                o.y + (o.turn % 2 ? u : v),
              );
            }
            ctx.lineTo(
              o.x + (o.turn % 2 ? 0 : (o.hinge * radius) / 2),
              o.y + (o.turn % 2 ? (o.hinge * radius) / 2 : 0),
            );
            ctx.stroke();
          }
          if (details)
            caption(ctx, o.kind + " " + o.confidence + "%", r[0], r[1] + 10);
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
  }, [
    drawing,
    crop,
    tool,
    data,
    line,
    show,
    plan,
    size,
    reading,
    blank,
    reference,
    details,
  ]);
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
                const fit = reading?.fit;
                patch({
                  crop: fit
                    ? [
                        crop[0] + crop[2] * fit[0],
                        crop[1] + crop[3] * fit[1],
                        crop[2] * fit[2],
                        crop[3] * fit[3],
                      ]
                    : trim(drawing, threshold),
                });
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
          <div className="sheetPaper" aria-busy={busy}>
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
            ) : !plan ? (
              failed ? (
                "Preview unavailable"
              ) : (
                "Reading on this device…"
              )
            ) : blank ? (
              "Original drawing · Trace walls in the editor"
            ) : show ? (
              <>
                <span className="dot walls" />
                Walls
                {!!reading?.repairs.length && (
                  <>
                    <span className="dot repairs" />
                    {count(reading.repairs.length, "repair")}
                  </>
                )}
                {!!plan.items?.length && (
                  <>
                    <span className="dot objects" />
                    {count(plan.items.length, "object")}
                  </>
                )}
                <button onClick={() => setShow(false)}>See original</button>
              </>
            ) : (
              <button onClick={() => setShow(true)}>Show detection</button>
            )}
          </div>
        </section>
        <section className="adjustments">
          <Report
            reading={
              recognizing
                ? undefined
                : reading && plan
                  ? { ...reading, plan }
                  : reading
            }
            failed={failed}
            progress={recognizing ? "Reading labels and dimensions…" : progress}
            settings={settings}
          />
          {!blank && automatic && (
            <div className="reviewOptions">
              <label>
                <input
                  type="checkbox"
                  checked={ocr}
                  onChange={(e) => enable(e.target.checked)}
                />
                Read English labels
              </label>
              {ocr && labels?.error && <p>OCR unavailable. Geometry only.</p>}
              {plan?.survey && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      checked={details}
                      onChange={(e) => display(e.target.checked)}
                    />
                    Show names and scores
                  </label>
                  {!!entries.length && (
                    <details>
                      <summary>
                        Review {rooms.length} spaces and {picks.length} objects
                      </summary>
                      <p>
                        Scores below 70% need review. Scores estimate evidence
                        strength.
                      </p>
                      <select
                        aria-label="Detection"
                        value={current}
                        onChange={(e) => index(+e.target.value)}
                      >
                        {entries.map((n, i) => (
                          <option key={i} value={i}>
                            {i + 1}. {n} ·{" "}
                            {score(i) === 100
                              ? "Confirmed"
                              : score(i) +
                                "%" +
                                (score(i) < 70 ? " · Review" : "")}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Correct type"
                        value={entries[current]}
                        onChange={(e) => {
                          if (!base || !plan.survey) return;
                          const value = e.target.value;
                          const items = picks.map((o, i) =>
                            i + rooms.length === current
                              ? {
                                  ...o,
                                  kind: value as Kind,
                                  swing: undefined,
                                  hinge: undefined,
                                  confidence: 100,
                                }
                              : o,
                          );
                          if (value === "Remove")
                            items.splice(current - rooms.length, 1);
                          revise({
                            base,
                            plan: {
                              ...plan,
                              items,
                              survey: {
                                ...plan.survey,
                                rooms: rooms.map((r, i) =>
                                  i === current
                                    ? { ...r, name: value, confidence: 100 }
                                    : r,
                                ),
                              },
                            },
                          });
                        }}
                      >
                        {(current < rooms.length
                          ? roomTypes
                          : [
                              ...Object.keys(sizes).filter(
                                (k) =>
                                  opening({
                                    ...picks[current - rooms.length],
                                    kind: k as Kind,
                                  }) === opening(picks[current - rooms.length]),
                              ),
                              "Remove",
                            ]
                        ).map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                      {edited?.base === base && (
                        <button onClick={() => revise(undefined)}>
                          Reset corrections
                        </button>
                      )}
                    </details>
                  )}
                  {!!plan.survey.dimensions.length && (
                    <p>
                      Printed values ·{" "}
                      {plan.survey.dimensions
                        .slice(0, 8)
                        .map((t) => t.text)
                        .join(" · ")}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
          {settings.fitted && (
            <div className="autoCrop">
              <span>Margins trimmed</span>
              <button
                onClick={() => {
                  patch({ crop: defaults.crop });
                  choose("preview");
                  setLine(null);
                }}
              >
                Full sheet
              </button>
            </div>
          )}
          <div
            className="readerMode"
            role="group"
            aria-label="Detection method"
          >
            <button
              aria-pressed={automatic}
              onClick={() => {
                patch({ automatic: true });
                setShow(true);
              }}
            >
              Automatic
            </button>
            <button
              aria-pressed={!automatic}
              onClick={() => {
                patch({ automatic: false });
                setShow(true);
              }}
            >
              Manual
            </button>
          </div>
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
                  const degrees = inspectPaper(data).tilt;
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
          {!automatic && (
            <>
              <label htmlFor="ink">
                Ink threshold{" "}
                <span className="scanValue" aria-hidden="true">
                  {threshold}
                </span>
                <input
                  id="ink"
                  type="range"
                  min="25"
                  max="250"
                  value={threshold}
                  onChange={(e) => patch({ threshold: +e.target.value })}
                />
              </label>
              <label htmlFor="stroke">
                Minimum wall stroke{" "}
                <span className="scanValue" aria-hidden="true">
                  {thickness} px
                </span>
                <input
                  id="stroke"
                  aria-valuetext={thickness + " px"}
                  type="range"
                  min="1"
                  max="10"
                  value={thickness}
                  onChange={(e) => patch({ thickness: +e.target.value })}
                />
              </label>
            </>
          )}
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
          {automatic && (
            <label title="Reconnect aligned strokes separated by up to 14 cm">
              <input
                type="checkbox"
                checked={repair}
                onChange={(e) => patch({ repair: e.target.checked })}
              />
              Repair small gaps
            </label>
          )}
          <label title="Fill gaps up to 30 cm between parallel wall faces">
            <input
              type="checkbox"
              checked={join}
              onChange={(e) => patch({ join: e.target.checked })}
            />
            Join double-line walls
          </label>
          {(invalid || distorted) && (
            <p role="alert">
              {invalid
                ? "Choose a width between 1 and 80 m."
                : "Crop closer to the building. Maximum depth is 120 m and aspect ratio is 6:1."}
            </p>
          )}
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
          disabled={busy || invalid || distorted || !plan || tool !== "preview"}
          onClick={() =>
            plan &&
            apply(
              blank
                ? {
                    ...plan,
                    source: reference,
                    pixels: new Uint8Array(plan.w * plan.h),
                    items: [],
                  }
                : plan,
              size,
              { file: original.file, adjust: settings },
            )
          }
        >
          {blank ? "Trace manually" : "Import plan"} <ArrowRight />
        </button>
      </div>
    </>
  );
}

function count(n: number, unit: string) {
  return n + " " + unit + (n === 1 ? "" : "s");
}

const issues = {
  empty:
    "No wall lines found. Try a closer crop or trace the image in the editor.",
  dense:
    "Too many lines for a usable model. Crop one floor or use Manual to filter the lines.",
  unclear:
    "No reliable wall pattern found. Crop to one floor or switch to Manual to check the lines.",
  open: "The outline has gaps. Check the green lines. The floor will use a rectangular base.",
  uncertain:
    "The readings disagree. Compare the green walls with the original before importing.",
};
function Report({
  reading,
  failed,
  progress,
  settings,
}: {
  reading?: Reading;
  failed?: boolean;
  progress?: string;
  settings: Adjustments;
}) {
  const { automatic, tilt, inverted } = settings;
  const issue = reading?.issue;
  const warning = !!issue || failed;
  const items = reading?.plan.items ?? [];
  const windows = items.filter((o) => isWindow(o.kind)).length;
  const doors = items.filter((o) => o.kind === "Door").length;
  const furniture = items.length - doors - windows;
  const summary = [
    automatic && reading ? count(reading.passes, "reading") : "Manual trace",
    tilt ? tilt + "° rotation" : null,
    inverted ? "inverted background" : null,
    reading?.repairs.length
      ? count(reading.repairs.length, "gap") + " repaired"
      : null,
    reading?.paired ? count(reading.paired, "wall pair") + " joined" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const detections = [
    doors ? count(doors, "door") : null,
    windows ? count(windows, "window") : null,
    furniture ? count(furniture, "other object") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div
      className="report"
      data-warning={!!warning}
      role="status"
      aria-atomic="true"
    >
      <strong>
        {warning ? (
          <CircleAlert />
        ) : reading ? (
          <ScanLine />
        ) : (
          <LoaderCircle className="spin" />
        )}
        {failed
          ? "Analysis interrupted"
          : issue
            ? "Review needed"
            : reading
              ? "Floor outline found"
              : progress}
      </strong>
      <p>
        {failed
          ? "Change the crop or detection method to retry."
          : issue
            ? issues[issue]
            : reading
              ? summary
              : "Checking the drawing on this device."}
      </p>
      {reading && !warning && detections && <p>{detections}</p>}
    </div>
  );
}

function caption(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
) {
  ctx.font = "bold 10px Arial";
  const width = ctx.measureText(label).width + 6;
  x = Math.max(0, Math.min(x, ctx.canvas.width - width));
  y = Math.max(12, Math.min(ctx.canvas.height, y));
  ctx.fillStyle = "#ffffffec";
  ctx.fillRect(x, y - 11, width, 14);
  ctx.fillStyle = "#163b31";
  ctx.fillText(label, x + 3, y);
}
function roomsForPreview(ctx: CanvasRenderingContext2D, plan: Plan) {
  for (const r of plan.survey?.rooms ?? []) {
    ctx.fillStyle = r.confidence < 70 ? "#e6bd671c" : "#418c8022";
    for (const box of r.runs) ctx.fillRect(...box);
    const label = r.confidence ? r.name + " " + r.confidence + "%" : "Unknown";
    const [x, y, w, h] = r.box;
    const anchor = r.runs.find(
      ([l, t, a, b]) =>
        r.center[0] >= l &&
        r.center[0] < l + a &&
        r.center[1] >= t &&
        r.center[1] < t + b,
    );
    const cx = anchor ? anchor[0] + anchor[2] / 2 : x + w / 2;
    caption(
      ctx,
      label,
      cx - label.length * 2.6,
      Math.min(y + h - 4, r.center[1] + 5),
    );
  }
}
