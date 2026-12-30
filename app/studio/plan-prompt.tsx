import { useEffect, useRef, useState } from "react";
import { ArrowRight, Download, X } from "lucide-react";
import { models, tiers } from "./ai-models";
import { useBrowserAI } from "./use-browser-ai";
import { renderPlan } from "./drawing";
import { describeFloor, propose, type FloorInput } from "./plan-edits";
import type { Plan } from "./plan";
import { detectRooms } from "./rooms";
import { frontPorch, yardAreas } from "./yard";
import { measureLevel } from "./structure";

type Props = {
  input: FloorInput;
  initial: string;
  floor: string;
  apply: (plan: Plan) => void;
  close: () => void;
};

function Drawing({ input }: { input: FloorInput }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { plan, width, height, below } = input;
  useEffect(() => {
    const canvas = ref.current!;
    const scale = 1200 / Math.max(plan.w, plan.h);
    canvas.width = Math.max(1, Math.round(plan.w * scale));
    canvas.height = Math.max(1, Math.round(plan.h * scale));
    const layout = measureLevel(plan, width, height, below);
    const porch = frontPorch(layout, height);
    const yard = plan.yard
      ? { areas: yardAreas(plan, layout.support, porch), porch }
      : undefined;
    renderPlan(
      canvas,
      plan,
      width,
      height,
      -1,
      null,
      null,
      false,
      0,
      false,
      "",
      below,
      1,
      { x: 0, y: 0 },
      false,
      height,
      yard,
    );
    const ctx = canvas.getContext("2d")!;
    const { rooms, unit } = detectRooms(plan, width, height, below);
    ctx.resetTransform();
    ctx.font = "bold 28px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    rooms.forEach((r, i) => {
      const [x, y, w, h] = r.runs.reduce((a, b) =>
        a[2] * a[3] > b[2] * b[3] ? a : b,
      );
      const u = ((x + w / 2) * scale) / unit,
        v = ((y + h / 2) * scale) / unit;
      ctx.beginPath();
      ctx.arc(u, v, 23, 0, 2 * Math.PI);
      ctx.fillStyle = "#184e3b";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "white";
      ctx.stroke();
      ctx.fillStyle = "white";
      ctx.fillText(String(i + 1), u, v + 1);
    });
  }, [plan, width, height, below]);
  return <canvas ref={ref} aria-label="Floor plan with numbered rooms" />;
}

export function PlanPrompt({ input, initial, floor, apply, close }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const ai = useBrowserAI();
  const {
    tier,
    model,
    task,
    cached,
    partial,
    busy: pending,
    error,
    setError,
  } = ai;
  const [manage, setManage] = useState(false);
  const setup = manage || !cached;
  const [text, setText] = useState(initial);
  const [draft, setDraft] = useState<ReturnType<typeof propose>>();
  const [before, showBefore] = useState(false);
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => {
      dialog.close();
    };
  }, []);
  function change(value: string) {
    setText(value);
    setDraft(undefined);
    showBefore(false);
    setError("");
  }
  function generate() {
    if (pending || !text.trim() || !cached) return;
    ai.start(
      {
        action: "generate",
        tier,
        prompt: text.trim(),
        floor: describeFloor(input),
      },
      (edits) => {
        try {
          setDraft(propose(input, edits, text));
          showBefore(false);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Try a different request.");
        }
      },
    );
  }
  return (
    <dialog
      className="planPrompt"
      ref={modal}
      aria-labelledby="promptHeading"
      onCancel={close}
    >
      <div className="dialogHead">
        <div>
          <h2 id="promptHeading">Edit with AI</h2>
          <p>{floor} · On-device AI</p>
        </div>
        <button onClick={close} aria-label="Close AI editor">
          <X />
        </button>
      </div>
      <div className="promptGrid">
        <div className="promptPreview">
          <Drawing
            input={{
              ...input,
              plan: draft && !before ? draft.plan : input.plan,
            }}
          />
          {draft && (
            <div>
              <button aria-pressed={before} onClick={() => showBefore(true)}>
                Current
              </button>
              <button aria-pressed={!before} onClick={() => showBefore(false)}>
                Proposed
              </button>
            </div>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (setup) {
              if (!ai.device || pending || task === "blocked") return;
              setManage(false);
              if (!cached) ai.start({ action: "download", tier });
            } else if (draft && before) showBefore(false);
            else if (draft) apply(draft.plan);
            else void generate();
          }}
        >
          {task === "blocked" ? (
            <div role="alert">
              <h3>AI is unavailable</h3>
              <p>{error}</p>
            </div>
          ) : !ai.device ? (
            <p role="status">Checking graphics and browser storage…</p>
          ) : setup ? (
            <>
              <div className="aiIntro">
                <h3>Choose your AI model</h3>
                <p>
                  Your prompts and plans stay on this device. Download once per
                  browser. Clearing site data removes the files.
                </p>
              </div>
              <fieldset className="aiModels" disabled={pending}>
                <legend>Model size</legend>
                {tiers.map((value) => {
                  const option = models[value];
                  return (
                    <label key={value}>
                      <input
                        type="radio"
                        name="aiTier"
                        checked={value === tier}
                        onChange={() => ai.choose(value)}
                      />
                      <span>
                        {option.name}
                        <small>
                          Qwen3 {option.parameters} ·{" "}
                          {value === "standard"
                            ? "Everyday edits"
                            : "More complex requests"}
                        </small>
                      </span>
                      <strong>
                        {ai.device?.cached.includes(value)
                          ? "Saved"
                          : "~" + option.size}
                      </strong>
                    </label>
                  );
                })}
              </fieldset>
              <div role="status">
                {pending ? (
                  <>
                    <p>
                      {task === "remove"
                        ? "Removing files…"
                        : "Preparing " + model.name + " · " + ai.progress + "%"}
                    </p>
                    {task !== "remove" && (
                      <progress
                        aria-label="Download and setup"
                        max={100}
                        value={ai.progress}
                      />
                    )}
                  </>
                ) : (
                  <p>
                    {error ||
                      "Allow about " +
                        (tier === "standard"
                          ? ai.device.half
                            ? "2.1"
                            : "2.7"
                          : ai.device.half
                            ? "3.5"
                            : "4.4") +
                        " GB of graphics memory for " +
                        model.name +
                        "."}
                  </p>
                )}
              </div>
              <div className="promptActions">
                {pending ? (
                  <button type="button" onClick={ai.stop}>
                    Cancel
                  </button>
                ) : (
                  <>
                    {(cached || partial) && (
                      <button
                        type="button"
                        onClick={() => ai.start({ action: "remove", tier })}
                      >
                        Remove files
                      </button>
                    )}
                    <button type="submit" className="primary">
                      {cached ? (
                        "Use " + model.name
                      ) : (
                        <>
                          <Download />
                          {partial ? "Resume" : "Download"} {model.name}
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="aiCurrent">
                <span>{model.name} · Saved in browser</span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setManage(true);
                    change(text);
                  }}
                >
                  Models
                </button>
              </div>
              <label htmlFor="planRequest">
                What would you like to change?
              </label>
              <textarea
                id="planRequest"
                maxLength={1000}
                required
                disabled={pending}
                value={text}
                onChange={(e) => change(e.target.value)}
                placeholder="Turn room 1 into a home office"
                rows={4}
              />
              {!draft && !pending && (
                <div className="promptIdeas">
                  {[
                    "Turn room 1 into a home office",
                    "Add two plants to room 1",
                    ...(!input.multiple
                      ? ["Design a 2-bedroom house with 1 bathroom"]
                      : []),
                  ].map((idea) => (
                    <button
                      type="button"
                      key={idea}
                      onClick={() => change(idea)}
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              )}
              <div role="status">
                {error ? (
                  <p className="promptError">{error}</p>
                ) : pending ? (
                  <p>
                    {task === "thinking"
                      ? "Planning changes on this device…"
                      : "Loading " + model.name + " · " + ai.progress + "%"}
                  </p>
                ) : draft ? (
                  <>
                    <ul>
                      {draft.changes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                    <p>You can undo this edit in one step.</p>
                  </>
                ) : (
                  <p>
                    Use the room numbers on the plan. Preview furniture edits or
                    a new single-floor layout before applying.
                  </p>
                )}
              </div>
              <div className="promptActions">
                {pending ? (
                  <button type="button" onClick={ai.stop}>
                    Stop
                  </button>
                ) : draft ? (
                  <button type="button" onClick={() => change(text)}>
                    Revise
                  </button>
                ) : null}
                <button
                  type="submit"
                  className="primary"
                  disabled={pending || !text.trim()}
                >
                  {draft ? (
                    <>
                      {before ? "Show proposal" : "Apply changes"}{" "}
                      <ArrowRight />
                    </>
                  ) : (
                    "Preview changes"
                  )}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </dialog>
  );
}
