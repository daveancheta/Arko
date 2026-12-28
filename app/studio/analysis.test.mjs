import { survey } from "./survey.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "./analysis.ts";
import { inspectPaper } from "./scan.ts";
import { defaults } from "./sheet.ts";
import { opening } from "./objects.ts";
import { paint } from "./plan.ts";

// Paired ground truth and simulated paper. The reader only sees the RGBA
// pixels. At this scale there are 40 pixels per metre.
const w = 480,
  h = 350;
function drawing({
  stroke = 6,
  outline = 0,
  ink = 25,
  shadow = 0,
  noise = 0,
  negative = false,
  decorations = false,
  breaks = false,
  mixed = false,
} = {}) {
  const expected = { w, h, pixels: new Uint8Array(w * h) };
  const paper = 247,
    signal = new Uint8Array(w * h).fill(paper);
  function mark([left, top, width, height], color = ink, line = 0) {
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (line && Math.min(x, y, width - 1 - x, height - 1 - y) >= line)
          continue;
        signal[(top + y) * w + left + x] = color;
      }
  }
  const t = stroke;
  const exterior = [
    [44, 38, 392, t],
    [44, 38, t, 268],
    [436 - t, 38, t, 268],
    [44, 306 - t, 67, t],
    [145, 306 - t, 291, t],
  ];
  const partitions = [
    [183, 38, t, 137],
    [183, 210, t, 96],
    [183, 220, 118, t],
    [340, 220, 96, t],
    [44, 156, 145, t],
    [303, 38, t, 116],
    [303, 154 - t, 133, t],
  ];
  for (const box of [...exterior, ...partitions]) {
    paint(expected, box);
    mark(box, ink, outline);
  }
  if (breaks)
    for (const gap of [
      [84, 38, 4, t],
      [183, 263, t, 4],
      [240, 220, 5, t],
      [303, 90, t, 2],
      [430, 240, t, 2],
      [44 + t, 156, 4, t],
    ])
      mark(gap, paper);
  if (mixed) {
    mark([183, 38 + t, t, 137 - t], 202);
    mark([183, 210, t, 96 - t], 202);
    mark([44 + t, 156, 139 - t, t], 202);
  }
  if (decorations) {
    mark([6, 6, 467, 337], ink, 2);
    for (const box of [
      [44, 23, 392, 2],
      [25, 38, 2, 268],
      [44, 318, 392, 2],
      [453, 38, 2, 268],
    ])
      mark(box);
    for (const x of [44, 183, 303, 435]) mark([x, 16, 1, 18]);
    for (const box of [
      [70, 58, 60, 81],
      [222, 73, 38, 82],
      [80, 186, 80, 36],
    ])
      mark(box, 115, 2);
    for (const x of [112, 120, 128, 136]) mark([x, 256, 6, 9], 35, 1);
    mark([353, 323, 113, 15], ink, 2);
  }
  function image() {
    const data = new Uint8ClampedArray(4 * w * h).fill(255);
    let seed = 82370;
    for (let i = 0; i < signal.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const light =
        signal[i] - (shadow * (i % w)) / w + (seed / 2 ** 32 - 0.5) * noise;
      data.fill(negative ? 255 - light : light, 4 * i, 4 * i + 3);
    }
    return { width: w, height: h, data };
  }
  return { mark, expected, image };
}
function overlap(predicted, expected) {
  let union = 0,
    common = 0;
  for (let i = 0; i < predicted.length; i++) {
    if (predicted[i] || expected[i]) union++;
    if (predicted[i] && expected[i]) common++;
  }
  return common / union;
}

for (const [description, options] of Object.entries({
  "dark printed walls": {},
  "one-pixel drawing": { stroke: 1 },
  "pencil on pale paper": { ink: 198 },
  "uneven lighting": { ink: 196, shadow: 100, noise: 17 },
  "faint partitions alongside dark walls": { mixed: true },
  "page frame, symbols and dimensions": { decorations: true },
  "paired CAD lines": { stroke: 8, outline: 1 },
  "outlined walls and symbols": { stroke: 8, outline: 2, decorations: true },
  "broken and shaded scan": {
    ink: 148,
    shadow: 73,
    noise: 21,
    decorations: true,
    breaks: true,
  },
})) {
  test("automatic wall mask on " + description, () => {
    const { expected, image } = drawing(options);
    const source = image(),
      before = source.data.slice();
    const result = analyze(source, 12, defaults);
    assert.ok(result.passes > 1);
    assert.equal(result.issue, undefined);
    assert.equal(result.closed, true);
    assert.equal(result.plan.source, source);
    assert.deepEqual(source.data, before);
    const match = overlap(result.plan.pixels, expected.pixels);
    assert.ok(match > 0.97, "wall intersection over union " + match);
    assert.equal(result.plan.items.filter(opening).length, 3);
    if (options.decorations)
      assert.ok(result.plan.items.some((o) => o.kind === "Bed"));
  });
}

test("deskew a low contrast negative before conversion", () => {
  const { data, width, height } = drawing({ negative: true }).image();
  const angle = (6.4 * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const original = data.slice();
  for (let i = 0; i < width * height; i++) {
    const x = (i % width) - width / 2,
      y = Math.floor(i / width) - height / 2;
    const u = Math.round(x * c + y * s + width / 2),
      v = Math.round(y * c - x * s + height / 2);
    const mark =
      u >= 0 &&
      v >= 0 &&
      u < width &&
      v < height &&
      original[(v * width + u) * 4] > 100;
    data.fill(mark ? 109 : 38, i * 4, i * 4 + 3);
  }
  const result = inspectPaper({ width, height, data });
  assert.equal(result.inverted, true);
  assert.ok(Math.abs(result.tilt + 6.4) < 0.3, "correction " + result.tilt);
  const aligned = inspectPaper(drawing().image());
  assert.deepEqual(aligned, { inverted: false, tilt: 0 });
});

test("repairs are optional, respect the drawing scale and never close a doorway", () => {
  const source = drawing({ breaks: true }).image();
  const fixed = analyze(source, 12, defaults);
  const unchanged = analyze(source, 12, { ...defaults, repair: false });
  const larger = analyze(source, 30, defaults);
  assert.equal(fixed.repairs.length, 6);
  assert.equal(unchanged.repairs.length, 0);
  assert.equal(fixed.plan.pixels[40 * w + 85], 1);
  assert.equal(unchanged.plan.pixels[40 * w + 85], 0);
  assert.equal(larger.plan.pixels[40 * w + 85], 0);
  assert.equal(fixed.plan.pixels[301 * w + 128], 0);
  assert.equal(fixed.plan.items.filter((o) => o.kind === "Door").length, 3);
});

test("glazing across a narrow gap distinguishes a window from a door", () => {
  const { mark, image } = drawing();
  mark([111, 302, 34, 1]);
  const reading = analyze(image(), 12, defaults);
  const window = reading.plan.items.find((o) => o.kind === "Window");
  assert.ok(window && Math.abs(window.x - 128) < 3);
  assert.equal(reading.plan.items.filter((o) => o.kind === "Door").length, 2);
});

test("a small room survives furniture suggestions and a stair is recognized from treads", () => {
  const { mark, image } = drawing();
  mark([64, 60, 82, 70], 25, 6);
  for (let i = 0; i < 12; i++) mark([212, 55 + i * 10, 43, 1], 55);
  const source = image();
  const withItems = analyze(source, 12, defaults).plan;
  const wallsOnly = analyze(source, 12, { ...defaults, objects: false }).plan;
  assert.deepEqual(withItems.pixels, wallsOnly.pixels);
  assert.ok(withItems.pixels[60 * w + 100]);
  assert.ok(withItems.items.some((o) => o.kind === "Stairs"));
  assert.ok(
    !withItems.items.some(
      (o) => o.x > 64 && o.x < 146 && o.y > 60 && o.y < 130,
    ),
  );
  assert.equal(wallsOnly.items?.length ?? 0, 0);
});

test("a supported oblique wall survives, a loose diagonal markup stays out", () => {
  const { mark, image } = drawing();
  mark([365, 235, 71, 71], 247);
  for (let i = 0; i <= 66; i++) {
    mark([364 + i, 299 - i, 6, 7]);
    mark([82 + i, 264 - i, 2, 2]);
  }
  const reading = analyze(image(), 12, defaults);
  assert.ok(reading.closed);
  assert.equal(reading.plan.pixels[269 * w + 396], 1);
  assert.equal(reading.plan.pixels[234 * w + 112], 0);
});

test("double-line joining and manual threshold overrides remain independent", () => {
  const source = drawing({ stroke: 8, outline: 1 }).image();
  const joined = analyze(source, 12, defaults);
  const separate = analyze(source, 12, { ...defaults, join: false });
  assert.ok(joined.paired >= 4);
  assert.equal(joined.plan.pixels[41 * w + 86], 1);
  assert.equal(separate.plan.pixels[41 * w + 86], 0);
  const faint = drawing({ ink: 195 }).image();
  const manual = { ...defaults, automatic: false, threshold: 145 };
  assert.equal(analyze(faint, 12, manual).issue, "empty");
  assert.ok(analyze(faint, 12, { ...manual, threshold: 220 }).closed);
});

test("blank paper and a line grid are not usable floor plans", () => {
  const { mark, image } = drawing();
  mark([0, 0, w, h], 255);
  assert.equal(analyze(image(), 12, defaults).issue, "empty");
  for (let i = 0; i < 16; i++) {
    mark([30 + i * 27, 25, 2, 290]);
    mark([30, 25 + i * 19, 407, 2]);
  }
  assert.equal(analyze(image(), 12, defaults).issue, "unclear");
});

// Resampling makes a two-pixel furniture rail appear three or four pixels
// thick. It lines up with the bottom of a partition across a door-sized gap.
test("resampled symbol edges cannot become a continuation of a thicker wall", () => {
  const original = drawing({
    ink: 157,
    shadow: 92,
    noise: 20,
    breaks: true,
    decorations: true,
  }).image();
  const width = 640,
    height = Math.round((h * width) / w);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = Math.max(0, ((x + 0.5) * w) / width - 0.5),
        v = Math.max(0, ((y + 0.5) * h) / height - 0.5);
      const i = Math.floor(u),
        j = Math.floor(v),
        fx = u - i,
        fy = v - j;
      const sample = (a, b) =>
        original.data[4 * (Math.min(h - 1, b) * w + Math.min(w - 1, a))];
      const top = sample(i, j) * (1 - fx) + sample(i + 1, j) * fx;
      const bottom = sample(i, j + 1) * (1 - fx) + sample(i + 1, j + 1) * fx;
      const offset = (y * width + x) * 4;
      data.fill(top * (1 - fy) + bottom * fy, offset, offset + 3);
    }
  const { plan, repairs } = analyze({ width, height, data }, 12, defaults);
  assert.equal(repairs.length, 6);
  assert.equal(plan.items.filter(opening).length, 3);
  assert.equal(plan.pixels[294 * width + 160], 0);
});

test("an opaque coloured floor fill is not mistaken for a slab of wall", () => {
  const { image, expected } = drawing();
  const source = image();
  for (let y = 38; y < 306; y++)
    for (let x = 44; x < 436; x++) {
      const i = y * w + x;
      if (expected.pixels[i]) continue;
      const tint = x < 183 && y < 156 ? [182, 192, 222] : [237, 226, 188];
      source.data.set(tint, 4 * i);
    }
  const { plan, issue } = analyze(source, 12, defaults);
  assert.equal(issue, undefined);
  assert.ok(overlap(plan.pixels, expected.pixels) > 0.97);
});

test("rooms follow flood boundaries and labels stay inside their own room", () => {
  const plan = analyze(
    drawing({ decorations: true }).image(),
    12,
    defaults,
  ).plan;
  const { survey: report, items } = survey(plan, 12, [
    { text: "BEDROOM", x: 0.22, y: 0.32, confidence: 94 },
    { text: "3.45m", x: 0.23, y: 0.37, confidence: 86 },
    { text: "Kitchen", x: 0.02, y: 0.02, confidence: 98 },
  ]);
  assert.equal(report.rooms.length, 5);
  assert.equal(
    report.rooms.filter((r) => r.name === "Bedroom" && r.confidence === 94)
      .length,
    1,
  );
  assert.ok(
    !report.rooms.some((r) => r.name === "Kitchen" && r.confidence === 98),
  );
  assert.equal(report.dimensions[0].text, "3.45m");
  assert.ok(
    report.walls.some((w) => w.exterior) &&
      report.walls.some((w) => !w.exterior),
  );
  for (const room of report.rooms) {
    const area =
      room.runs.reduce((n, [, , w, h]) => n + w * h, 0) * report.unit ** 2;
    assert.ok(Math.abs(area - room.area) < 1e-6);
  }
  assert.ok(items.some((o) => o.kind === "Bed" && o.span && o.confidence > 70));
});
test("empty unlabeled spaces have no inferred furnishings", () => {
  const plan = analyze(
    drawing({ shadow: 22, noise: 8 }).image(),
    12,
    defaults,
  ).plan;
  const result = survey(plan, 12, []);
  assert.ok(result.survey.rooms.length >= 4);
  assert.ok(result.items.every(opening));
  assert.ok(
    result.survey.rooms.every(
      (r) => r.name === "Unclassified" || r.name === "Hallway",
    ),
  );
});

test("shared kitchen outlines separate an inset basin from four burner rings", () => {
  const { mark, image } = drawing();
  for (const x of [51, 87, 123]) mark([x, 45, 37, 32], 60, 1);
  mark([58, 50, 23, 21], 60, 1);
  for (const x of [97, 114])
    for (const y of [53, 68])
      for (let i = 0; i < 64; i++)
        mark(
          [
            Math.round(x + 4 * Math.cos(i / 10)),
            Math.round(y + 4 * Math.sin(i / 10)),
            1,
            1,
          ],
          60,
        );
  const plan = analyze(image(), 12, defaults).plan;
  const result = survey(plan, 12, [
    { text: "KITCHEN", confidence: 94, x: 0.23, y: 0.32 },
  ]);
  const kinds = result.items
    .filter((o) => !opening(o))
    .sort((a, b) => a.x - b.x)
    .map((o) => o.kind);
  assert.deepEqual(kinds, ["Sink", "Stove", "Cabinet"]);
  assert.equal(result.survey.rooms.length, 5);
});
