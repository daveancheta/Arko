import { type Plan, type Rect, solids } from "./plan";
import { type Item, parts, opening, dimensions } from "./objects";
import type { Marker } from "./scene";

export function symbol(
  ctx: CanvasRenderingContext2D,
  o: Item,
  unit: number,
  height: number,
  selected: boolean,
) {
  const [w, d] = dimensions(o).map((n) => n / unit);
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate((o.turn * Math.PI) / 2);
  ctx.strokeStyle = "#515649";
  ctx.lineWidth = 0.66;
  const box = (x: number, y: number, s: number, t: number, r = 0) => {
    ctx.beginPath();
    ctx.roundRect(x, y, s, t, r);
    ctx.fill();
    ctx.stroke();
  };
  if (opening(o)) {
    ctx.fillStyle = "#f6f8f6";
    ctx.fillRect(-w / 2, -d / 2 - 1, w, d + 2);
    if (o.kind === "Door") {
      ctx.strokeStyle = "#8d9387";
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.arc(-w / 2, 0, w, -Math.PI / 2, 0);
      ctx.stroke();
      ctx.fillStyle = "#ad8d66";
      box(-w / 2, -w, 1.8, w);
    } else {
      ctx.fillStyle = "#d3e8e7";
      box(-w / 2, -d * 0.32, w, d * 0.64);
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      ctx.stroke();
    }
  } else if (o.kind === "Plant") {
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = i % 2 ? "#94a57b" : "#607455";
      ctx.rotate(2.4);
      ctx.beginPath();
      ctx.ellipse(0, w * 0.23, w * 0.14, w * 0.33, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    for (const [c, x, , z, s, , t, round] of parts(o.kind, height)) {
      const color =
        c === "#a16c47"
          ? "#d2b493"
          : c === "#708478"
            ? "#99ada0"
            : o.kind === "Rug"
              ? "#e6dfd2"
              : c;
      ctx.fillStyle = color;
      const radius = round
        ? Math.min(s * w, t * d) * 0.5
        : ["Bed", "Sofa", "Armchair"].includes(o.kind)
          ? 1.9
          : 0.35;
      box((x - s / 2) * w, (z - t / 2) * d, s * w, t * d, radius);
    }
  }
  if (selected) {
    ctx.strokeStyle = "#007b60";
    ctx.lineWidth = 1.8;
    ctx.strokeRect(-w / 2 - 2, -d / 2 - 2, w + 4, d + 4);
  }
  ctx.restore();
}

export function renderPlan(
  canvas: HTMLCanvasElement,
  plan: Plan,
  width: number,
  height: number,
  selected: number,
  drag: Item | null,
  preview: Rect | null,
  erase: boolean,
  marker: Marker | null,
  reference: number,
  grid = false,
  mode = "",
  below?: Plan,
) {
  const { w, h, source } = plan;
  const ctx = canvas.getContext("2d")!;
  const unit = width / w;
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (source && reference > 0) {
    const img = document.createElement("canvas");
    img.width = w;
    img.height = h;
    img.getContext("2d")!.putImageData(source, 0, 0);
    ctx.globalAlpha = reference;
    ctx.drawImage(img, 0, 0);
    ctx.globalAlpha = 1;
  }
  if (plan.floor) {
    ctx.fillStyle = "#eadac4";
    for (const box of solids({ ...plan, pixels: plan.floor }))
      ctx.fillRect(...box);
  }
  if (grid) {
    const step = Math.max(0.1 / unit, 2);
    for (let i = 0; i * step < w; i++) {
      ctx.fillStyle = i % 10 ? "#395e5110" : "#395e5130";
      ctx.fillRect(i * step, 0, 0.45, h);
    }
    for (let i = 0; i * step < h; i++) {
      ctx.fillStyle = i % 10 ? "#395e5110" : "#395e5130";
      ctx.fillRect(0, i * step, w, 0.45);
    }
  }
  if (below) {
    ctx.fillStyle = "#446d6340";
    for (const box of solids(below)) ctx.fillRect(...box);
  }
  ctx.fillStyle = source ? "#2b594c" : "#2c3733";
  for (const r of solids(plan)) ctx.fillRect(...r);
  const items = plan.items ?? [];
  // Rugs stay below furniture even if the user adds one last.
  for (const rugs of [true, false]) {
    items.forEach((obj, i) => {
      const o = i === selected && drag ? drag : obj;
      if ((o.kind === "Rug") === rugs)
        symbol(ctx, o, unit, height, i === selected);
    });
  }
  if (preview) {
    ctx.fillStyle =
      erase || mode === "Void"
        ? "#d36f5dcc"
        : mode === "Wall"
          ? "#548c76"
          : "#548c7660";
    ctx.fillRect(...preview);
  }
  if (marker) {
    ctx.save();
    ctx.translate(marker.x, marker.y);
    ctx.rotate(-marker.heading);
    const s = Math.max(h, w) / 400;
    ctx.scale(s, s);
    ctx.fillStyle = "#0b7e673c";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-24, -38);
    ctx.lineTo(24, -38);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#086854";
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
