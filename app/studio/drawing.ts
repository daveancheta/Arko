import type { Plan, Rect } from "./plan";
import { floorRects, wallRects } from "./measured";
import { fitOpening } from "./architecture";
import { stairFlight } from "./stairs";
import { grounds, type Ground } from "./yard";
import { type Item, parts, opening, dimensions, isConnection } from "./objects";

export function symbol(
  ctx: CanvasRenderingContext2D,
  o: Item,
  unit: number,
  height: number,
  selected: boolean,
  walls?: Rect[],
  connected = false,
) {
  const [w, depth] = dimensions(o).map((n) => n / unit);
  const vertical = !!(o.turn % 2);
  const fit =
    walls && opening(o)
      ? fitOpening(walls, o.x, o.y, w, vertical, unit)
      : undefined;
  const d = fit?.rect[vertical ? 2 : 3] ?? depth;
  ctx.save();
  ctx.translate(
    fit && vertical ? fit.center : o.x,
    fit && !vertical ? fit.center : o.y,
  );
  ctx.rotate((o.turn * Math.PI) / 2);
  ctx.strokeStyle = "#515649";
  const ink = Math.min(1, 0.03 / unit);
  ctx.lineWidth = 0.66 * ink;
  const box = (x: number, y: number, s: number, t: number, r = 0) => {
    ctx.beginPath();
    ctx.roundRect(x, y, s, t, r);
    ctx.fill();
    ctx.stroke();
  };
  if (opening(o)) {
    ctx.fillStyle = "#f6f8f6";
    ctx.fillRect(-w / 2, -d / 2 - ink, w, d + 2 * ink);
    if (o.kind === "Door") {
      ctx.strokeStyle = "#8d9387";
      ctx.lineWidth = 0.75 * ink;
      ctx.beginPath();
      ctx.arc(-w / 2, 0, w, -Math.PI / 2, 0);
      ctx.stroke();
      ctx.fillStyle = "#ad8d66";
      box(-w / 2, -w, 1.8 * ink, w);
    } else {
      ctx.fillStyle = "#d3e8e7";
      box(-w / 2, -d * 0.32, w, d * 0.64);
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      ctx.stroke();
    }
  } else if (o.kind === "Elevator") {
    ctx.fillStyle = "#e1e6e4";
    box(-w / 2, -d / 2, w, d);
    ctx.fillStyle = "#f7faf9";
    box(-w * 0.4, -d * 0.4, w * 0.8, d * 0.8);
    ctx.beginPath();
    ctx.moveTo(-w * 0.4, -d * 0.4);
    ctx.lineTo(w * 0.4, d * 0.4);
    ctx.moveTo(w * 0.4, -d * 0.4);
    ctx.lineTo(-w * 0.4, d * 0.4);
    ctx.stroke();
    ctx.fillStyle = "#215945";
    ctx.fillRect(-w * 0.3, d * 0.4, w * 0.6, d * 0.1);
  } else if (o.kind === "Stairs" || o.kind === "Ladder") {
    const ladder = o.kind === "Ladder";
    const risers = ladder ? 5 : stairFlight(o, height, connected).risers;
    ctx.fillStyle = ladder ? "#ede8da" : "#d2b493";
    box(-w / 2, -d / 2, w, d);
    if (ladder) {
      ctx.fillStyle = "#515649";
      for (const side of [-1, 1])
        ctx.fillRect(side * w * 0.38 - w * 0.04, -d / 2, w * 0.08, d);
    }
    ctx.beginPath();
    for (let i = 1; i < risers; i++) {
      const y = d * (i / risers - 0.5);
      ctx.moveTo(-w / 2, y);
      ctx.lineTo(w / 2, y);
    }
    ctx.stroke();
    const size = Math.min(w * 0.2, d * 0.19);
    ctx.beginPath();
    ctx.moveTo(0, d * 0.34);
    ctx.lineTo(0, -d * 0.34);
    ctx.moveTo(-size, -d * 0.34 + size);
    ctx.lineTo(0, -d * 0.34);
    ctx.lineTo(size, -d * 0.34 + size);
    ctx.lineWidth = Math.max(ink * 1.8, size * 0.26);
    ctx.strokeStyle = "#fffdf6";
    ctx.stroke();
    ctx.lineWidth *= 0.56;
    ctx.strokeStyle = "#1c5440";
    ctx.stroke();
  } else if (o.kind === "Tree") {
    ctx.strokeStyle = "#466345";
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      ctx.fillStyle = i % 2 ? "#739661" : "#85a76a";
      ctx.beginPath();
      ctx.ellipse(
        w * Math.cos(angle) * 0.27,
        d * Math.sin(angle) * 0.27,
        w * 0.215,
        d * 0.215,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "#96b773";
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.32, d * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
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
    for (const [c, x, , z, s, , t, round] of parts(o.kind, height, o.workstation)) {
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
    ctx.lineWidth = 1.8 * ink;
    ctx.strokeRect(
      -w / 2 - 2 * ink,
      -d / 2 - 2 * ink,
      w + 4 * ink,
      d + 4 * ink,
    );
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
  reference: number,
  grid = false,
  mode = "",
  below?: Plan,
  zoom = 1,
  pan = { x: 0, y: 0 },
  connected = false,
  lowerHeight = height,
  yard?: { areas: Map<Ground, Rect[]>; porch?: Rect },
  ground: Ground = "Lawn",
) {
  const { w, h, source } = plan;
  const ctx = canvas.getContext("2d")!;
  const unit = width / w;
  // Zoom in drawing coordinates instead of magnifying an already rasterized
  // image. Subpixel walls regain their intended thickness as you zoom in.
  ctx.resetTransform();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale((canvas.width / w) * zoom, (canvas.height / h) * zoom);
  ctx.translate(pan.x - w / 2, pan.y - h / 2);
  const fillRects = (rects: Rect[]) => {
    ctx.beginPath();
    for (const rect of rects) ctx.rect(...rect);
    ctx.fill();
  };
  if (yard) {
    for (const [kind, rects] of yard.areas) {
      ctx.fillStyle = grounds[kind].swatch;
      fillRects(rects);
      if (kind === "Deck" || kind === "Patio" || kind === "Flower bed") {
        ctx.save();
        ctx.clip();
        const tile = document.createElement("canvas");
        tile.width = tile.height = 48;
        const pen = tile.getContext("2d")!;
        pen.fillStyle = "#61473950";
        if (kind === "Flower bed") {
          for (const i of [12, 36]) {
            pen.beginPath();
            pen.arc(i, i, 7, 0, 2 * Math.PI);
            pen.fillStyle = i === 12 ? "#fff6d8" : "#dec5e6";
            pen.fill();
          }
        } else {
          pen.fillRect(0, 0, 48, 2);
          if (kind === "Deck") pen.fillRect(0, 24, 48, 2);
          else pen.fillRect(0, 0, 2, 48);
        }
        const pattern = ctx.createPattern(tile, "repeat")!;
        pattern.setTransform(new DOMMatrix().scale(0.6 / (48 * unit)));
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    }
    if (yard.porch) {
      ctx.fillStyle = "#d4d2c6";
      ctx.fillRect(...yard.porch);
    }
  }
  if (source && reference > 0) {
    const img = document.createElement("canvas");
    img.width = w;
    img.height = h;
    img.getContext("2d")!.putImageData(source, 0, 0);
    ctx.globalAlpha = reference;
    ctx.drawImage(img, 0, 0);
    ctx.globalAlpha = 1;
  }
  const slabs = floorRects(plan);
  if (slabs) {
    ctx.fillStyle = "#eadac4";
    fillRects(slabs);
  }
  if (grid) {
    const pixels = (canvas.width / w) * zoom;
    const step = ((0.1 / unit) * pixels < 3 ? 1 : 0.1) / unit;
    const line = 1.2 / pixels;
    const x0 = w / 2 - pan.x - w / (2 * zoom);
    const y0 = h / 2 - pan.y - h / (2 * zoom);
    for (let i = Math.ceil(x0 / step); i * step < x0 + w / zoom; i++) {
      ctx.fillStyle = i % 10 ? "#395e5110" : "#395e5130";
      ctx.fillRect(i * step, 0, line, h);
    }
    for (let i = Math.ceil(y0 / step); i * step < y0 + h / zoom; i++) {
      ctx.fillStyle = i % 10 ? "#395e5110" : "#395e5130";
      ctx.fillRect(0, i * step, w, line);
    }
  }
  if (below) {
    ctx.fillStyle = "#446d6340";
    fillRects(wallRects(below));
    ctx.save();
    ctx.globalAlpha = 0.46;
    for (const o of below.items ?? [])
      if (isConnection(o))
        symbol(ctx, o, unit, lowerHeight, false, undefined, true);
    ctx.restore();
  }
  ctx.fillStyle = source ? "#2b594c" : "#2c3733";
  const walls = wallRects(plan);
  fillRects(walls);
  const items = plan.items ?? [];
  // Keep seating visible even when the pool or rug was placed last.
  for (const base of [true, false]) {
    items.forEach((obj, i) => {
      const o = i === selected && drag ? drag : obj;
      if ((o.kind === "Rug" || o.kind === "Pool") === base)
        symbol(ctx, o, unit, height, i === selected, walls, connected);
    });
  }
  if (preview) {
    if (mode === "Surface" && yard) {
      ctx.save();
      ctx.beginPath();
      for (const rects of yard.areas.values())
        for (const r of rects) ctx.rect(...r);
      ctx.clip();
      ctx.fillStyle = grounds[ground].swatch + "db";
      ctx.fillRect(...preview);
      ctx.strokeStyle = "#215945";
      ctx.lineWidth = 0.04 / unit / zoom;
      ctx.strokeRect(...preview);
      ctx.restore();
      return;
    }
    ctx.fillStyle =
      erase || mode === "Void"
        ? "#d36f5dcc"
        : mode === "Wall"
          ? "#548c76"
          : "#548c7660";
    ctx.fillRect(...preview);
  }
}
