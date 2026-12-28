import { footprint } from "./footprint.ts";
import { recognize, item, sizes } from "./objects.ts";
import { detect, joinFaces, solids, type Plan, type Rect } from "./plan.ts";
import { tones } from "./scan.ts";
import type { Adjustments } from "./sheet";
import { trace, angledWalls, stairFlights } from "./strokes.ts";

export type Detection = Pick<
  Adjustments,
  "automatic" | "threshold" | "thickness" | "objects" | "join" | "repair"
>;
export type ReadRequest = {
  image: ImageData;
  metres: number;
  options: Detection;
};
export type Reading = {
  plan: Plan;
  passes: number;
  repairs: Rect[];
  paired: number;
  closed: boolean;
  fit?: Rect;
  issue?: "empty" | "dense" | "open" | "uncertain" | "unclear";
};
export type Progress = (stage: string) => void;

function agreement(a: Uint8Array, b: Uint8Array) {
  let union = 0,
    both = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] || b[i]) union++;
    if (a[i] && b[i]) both++;
  }
  return union ? both / union : 0;
}

// Morphological opening suppresses fine text, glazing rails and door swings.
// Always compare against the untouched ink so one-pixel CAD walls survive.
function broadStrokes(ink: Uint8Array, w: number, h: number, minimum = 3) {
  const mask = new Uint8Array(ink.length);
  if (minimum === 2) {
    for (let y = 0; y < h - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const i = y * w + x;
        if (ink[i] && ink[i + 1] && ink[i + w] && ink[i + w + 1])
          mask[i] = mask[i + 1] = mask[i + w] = mask[i + w + 1] = 1;
      }
    return mask;
  }
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (
        !ink[i] ||
        !ink[i - 1] ||
        !ink[i + 1] ||
        !ink[i - w] ||
        !ink[i + w] ||
        !ink[i - w - 1] ||
        !ink[i - w + 1] ||
        !ink[i + w - 1] ||
        !ink[i + w + 1]
      )
        continue;
      for (let row = i - w; row <= i + w; row += w)
        mask[row - 1] = mask[row] = mask[row + 1] = 1;
    }
  return mask;
}

function candidate(
  ink: Uint8Array,
  w: number,
  h: number,
  metres: number,
  options: Detection,
) {
  const result = trace(ink, w, h, metres, options.join, options.repair);
  const { plan, strokes, support, junctions, crowded, repairs } = result;
  if (strokes >= 2 && !crowded) angledWalls(plan, ink, result.typical);
  const lot = footprint(plan, metres);
  let area = 0,
    native = 0;
  for (let i = 0; i < ink.length; i++)
    if (plan.pixels[i]) {
      area++;
      native += ink[i];
    }
  const coverage = area / (w * h);
  // Perpendicular junctions naturally share some ink. Overlapping runs
  // along the same axis instead suggest rails or duplicated wall faces.
  const overlap = Math.max(
    result.doubleCounted / Math.max(1, support),
    result.inkArea / Math.max(1, area) - 1.1,
  );
  const supportRatio = native / Math.max(1, area);
  // Prefer supported lengths and junctions over isolated fragments. Cap both
  // rewards so a dense hatch cannot win by producing hundreds of crossings.
  const score =
    (lot.closed ? 12 : 0) +
    4 * supportRatio -
    20 * overlap +
    2 *
      Math.min(
        5.4,
        Math.max(0, support - result.doubleCounted) / Math.max(w, h),
      ) +
    0.42 * Math.min(result.openings, 14) +
    0.45 * Math.min(16, junctions) -
    0.11 * strokes -
    0.18 * repairs.length -
    Math.max(0, coverage - 0.26) * 90 -
    (crowded ? 20 : 0);
  return { ...result, lot, score, agreement: 0 };
}

function bestReading(
  image: ImageData,
  metres: number,
  options: Detection,
  progress: Progress,
) {
  const { width: w, height: h } = image;
  progress("Balancing contrast");
  const { contrast, levels } = tones(image);
  const readings: ReturnType<typeof candidate>[] = [];
  levels.forEach((level, index) => {
    progress("Checking wall lines · " + (index + 1) + " of " + levels.length);
    const ink = contrast.map((v) => Number(v >= level));
    const base = candidate(ink, w, h, metres, options);
    // Low contrasts pick up antialiased edges of annotation and window
    // lines. Use them when they add meaningful structural evidence.
    const faintPenalty = index > 1 ? 2 : 0;
    base.score -= faintPenalty;
    readings.push(base);
    if (index === 0 && base.typical <= 5) {
      const fine = candidate(broadStrokes(ink, w, h, 2), w, h, metres, options);
      if (
        fine.junctions >= 4 &&
        agreement(base.plan.pixels, fine.plan.pixels) < 0.995
      ) {
        fine.score += 2;
        readings.push(fine);
      }
    }
    if (index === 0 || index === 2) {
      const bold = candidate(broadStrokes(ink, w, h), w, h, metres, options);
      if (
        bold.support > Math.max(w, h) * 1.25 &&
        bold.junctions >= 4 &&
        agreement(base.plan.pixels, bold.plan.pixels) < 0.995
      ) {
        // A coherent network of solid strokes is stronger evidence than the same
        // network reconstructed from fragments of window and dimension lines.
        bold.score += index === 0 ? 4 : -faintPenalty;
        readings.push(bold);
      }
    }
  });
  progress("Checking gaps and enclosures");
  // Compare the actual traces. A wall found at multiple contrasts carries
  // more weight than extra texture picked up only by the most sensitive pass.
  for (let i = 0; i < readings.length; i++)
    for (let j = 0; j < i; j++) {
      const a = readings[i],
        b = readings[j];
      const common = agreement(a.plan.pixels, b.plan.pixels);
      a.agreement += common;
      b.agreement += common;
    }
  const rank = (r: (typeof readings)[number]) =>
    r.score + (14 * r.agreement) / Math.max(1, readings.length - 1);
  const best = readings.reduce((a, b) => (rank(b) > rank(a) ? b : a));
  const uncertain =
    readings.length > 1 && best.agreement / (readings.length - 1) < 0.48;
  const { plan, lot, repairs, paired, typical, crowded } = best;
  // The outside flood can also "close" an image frame, regular grid or a
  // textured photo. Check how much of the actual drawing the trace explains.
  let dark = 0,
    explained = 0,
    texture = 0;
  for (let i = 0; i < contrast.length; i++) {
    if (contrast[i] >= levels[0]) {
      dark++;
      explained += plan.pixels[i];
    }
    if (contrast[i] >= Math.max(18, levels[0] * 0.5)) texture++;
  }
  const gridded = best.junctions > Math.max(48, 3 * best.strokes);
  const onlyFrame =
    best.strokes <= 6 && typical <= 2 && lot.closed && explained < dark * 0.28;
  const busyPaper =
    texture > w * h * 0.32 &&
    Math.min(...levels) > 40 &&
    (!lot.closed || repairs.length > 12);
  const unclear =
    gridded ||
    onlyFrame ||
    busyPaper ||
    (!lot.closed && explained < dark * 0.075 && best.junctions < 4);
  const walls = { ...plan, source: image };
  progress("Checking openings and objects");
  let result: Plan = walls;
  if (options.objects && !crowded && !unclear) {
    const cutoff = Math.max(Math.min(...levels), Math.round(levels[0] * 0.74));
    const ink = contrast.map((v) => Number(v >= cutoff));
    const flights = lot.closed
      ? stairFlights(ink, walls, metres, lot.mask)
      : [];
    result = recognize(walls, metres, 0, {
      ink,
      inside: lot.closed ? lot.mask : undefined,
      thinWalls: typical === 1,
      symbols: flights.map(([x, y, a, b]) =>
        item(
          "Stairs",
          x + a / 2,
          y + b / 2,
          Number(a > b),
          (Math.max(a, b) * metres) / w / sizes.Stairs[1],
        ),
      ),
    });
  }
  return {
    plan: result,
    lot,
    passes: readings.length,
    unclear,
    repairs,
    paired,
    crowded,
    uncertain,
  };
}

function byHand(image: ImageData, metres: number, options: Detection) {
  const raw = detect(image, options.threshold, options.thickness);
  const walls = options.join ? joinFaces(raw, metres) : raw;
  const plan = options.objects
    ? recognize(walls, metres, options.threshold)
    : walls;
  return {
    plan,
    lot: footprint(plan, metres),
    passes: 1,
    unclear: false,
    repairs: [],
    paired: 0,
    crowded: false,
    uncertain: false,
  };
}

export function analyze(
  image: ImageData,
  metres: number,
  options: Detection,
  progress: Progress = () => {},
): Reading {
  const { plan, lot, passes, repairs, paired, crowded, uncertain, unclear } =
    options.automatic
      ? bestReading(image, metres, options, progress)
      : byHand(image, metres, options);
  const { w, h, pixels } = plan;
  const area = pixels.reduce((n, p) => n + p, 0);
  const issue = !area
    ? "empty"
    : unclear
      ? "unclear"
      : crowded || area > w * h * 0.5 || solids(plan).length > 2200
        ? "dense"
        : !lot.closed
          ? "open"
          : uncertain
            ? "uncertain"
            : undefined;
  const [x, y, width, depth] = lot.rect;
  const l = Math.max(0, x - 4),
    t = Math.max(0, y - 4);
  const fit: Rect | undefined = lot.closed
    ? [
        l / w,
        t / h,
        (Math.min(w, x + width + 4) - l) / w,
        (Math.min(h, y + depth + 4) - t) / h,
      ]
    : undefined;
  return { plan, passes, repairs, paired, closed: lot.closed, issue, fit };
}
