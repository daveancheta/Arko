import { paint, type Plan, type Rect } from "./plan.ts";

// Coordinates are half-open. For a vertical stroke the two axes exchange roles.
type Stroke = {
  vertical: boolean;
  a: number;
  b: number;
  lo: number;
  hi: number;
  paired?: boolean;
};
const length = (s: Stroke) => s.b - s.a;
const thickness = (s: Stroke) => s.hi - s.lo;
function rect(s: Stroke): Rect {
  return s.vertical
    ? [s.lo, s.a, thickness(s), length(s)]
    : [s.a, s.lo, length(s), thickness(s)];
}
type RowRun = { left: number[]; right: number[]; row: number };

// Pool adjacent scanlines rather than treating every antialiased stair step
// as a different wall. A one-pixel nick can occur within a long printed line.
function scan(
  ink: Uint8Array,
  w: number,
  h: number,
  vertical: boolean,
  min: number,
  max: number,
) {
  const rows = vertical ? w : h,
    cols = vertical ? h : w,
    step = vertical ? w : 1,
    stride = vertical ? 1 : w;
  let active: RowRun[] = [];
  const strokes: Stroke[] = [];
  function median(samples: number[]) {
    return samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)];
  }
  function finish(run: RowRun) {
    const t = run.left.length;
    if (t > max) return;
    const a = median(run.left),
      b = median(run.right);
    if (b - a >= Math.max(min, t * 1.8))
      strokes.push({ vertical, a, b, lo: run.row, hi: run.row + t });
  }
  for (let row = 0; row < rows; row++) {
    const offset = row * stride,
      next: RowRun[] = [];
    let k = 0;
    for (let x = 0; x < cols;) {
      if (!ink[offset + x * step]) {
        x++;
        continue;
      }
      const a = x;
      let holes = 0;
      while (x < cols) {
        if (ink[offset + x * step]) {
          x++;
          continue;
        }
        if (
          x - a >= 3 &&
          x + 2 < cols &&
          ink[offset + (x + 1) * step] &&
          ink[offset + (x + 2) * step] &&
          holes < 1 + (x - a) * 0.06
        ) {
          holes++;
          x++;
          continue;
        }
        break;
      }
      if (x - a < min) continue;
      const tolerance = Math.max(3, Math.min(max * 0.5, (x - a) * 0.19));
      while (k < active.length && active[k].left[0] < a - tolerance)
        finish(active[k++]);
      let run = active[k];
      if (
        run &&
        Math.abs(run.left[0] - a) <= tolerance &&
        Math.abs(run.right[0] - x) <= tolerance
      )
        k++;
      else run = { left: [], right: [], row };
      run.left.push(a);
      run.right.push(x);
      next.push(run);
    }
    while (k < active.length) finish(active[k++]);
    active = next;
  }
  active.forEach(finish);
  return strokes;
}

// Join two thin, parallel wall outlines only when they agree along their
// length. Neighbouring furniture rails, stairs and door gaps must stay open.
function pairFaces(lines: Stroke[], unit: number) {
  const maxGap = Math.min(18, Math.floor(0.3 / unit)),
    maxLine = Math.max(2, Math.min(5, 0.09 / unit));
  const used = new Set<Stroke>(),
    result: Stroke[] = [];
  const ordered = lines.slice().sort((a, b) => length(b) - length(a));
  // Three short, equally aligned parallel strokes usually denote glazing
  // or stair treads. Do not fuse them into solid wall panels.
  for (const line of lines) {
    if (thickness(line) > maxLine || length(line) * unit > 2.65) continue;
    const tracks = lines.filter(
      (t) =>
        t.vertical === line.vertical &&
        thickness(t) <= maxLine &&
        Math.abs(t.lo - line.lo) <= maxGap + 2 &&
        Math.abs(t.a - line.a) <= 4 &&
        Math.abs(t.b - line.b) <= 4,
    );
    if (tracks.length >= 3) for (const l of tracks) used.add(l);
  }
  for (const line of ordered) {
    if (used.has(line)) continue;
    if (thickness(line) > maxLine) {
      result.push(line);
      continue;
    }
    // At a T junction, a continuous outer face can have several collinear
    // fragments opposite it. Require ink along almost that entire other face.
    const rows = new Map<number, Stroke[]>();
    for (const mate of ordered) {
      if (
        mate === line ||
        used.has(mate) ||
        mate.vertical !== line.vertical ||
        thickness(mate) > maxLine
      )
        continue;
      const gap = Math.max(mate.lo - line.hi, line.lo - mate.hi);
      if (
        gap < 1 ||
        gap > maxGap ||
        mate.a < line.a - maxGap - 2 ||
        mate.b > line.b + maxGap + 2 ||
        mate.a >= line.b ||
        mate.b <= line.a
      )
        continue;
      if (!rows.has(mate.lo)) rows.set(mate.lo, []);
      rows.get(mate.lo)!.push(mate);
    }
    let best: Stroke | undefined,
      matches: Stroke[] = [],
      cost = Infinity;
    for (const row of rows.values()) {
      const left = Math.min(...row.map((t) => t.a)),
        right = Math.max(...row.map((t) => t.b));
      const lo = Math.min(line.lo, row[0].lo),
        hi = Math.max(line.hi, row[0].hi);
      if (
        Math.max(Math.abs(left - line.a), Math.abs(right - line.b)) >
        maxGap + 2
      )
        continue;
      const overlap = row.reduce(
        (s, t) => s + Math.min(line.b, t.b) - Math.max(line.a, t.a),
        0,
      );
      if (
        (hi - lo) * unit > 0.33 ||
        overlap < 0.68 * length(line) ||
        overlap < 2.1 * (hi - lo) ||
        length(line) - overlap > Math.max(hi - lo + 2, 0.18 * length(line))
      )
        continue;
      row.sort((a, b) => a.a - b.a);
      if (row.some((t, i) => i > 0 && t.a - row[i - 1].b > maxGap)) continue;
      const value = length(line) - overlap + 0.4 * (hi - lo);
      if (value >= cost) continue;
      cost = value;
      best = {
        ...line,
        a: Math.min(line.a, left),
        b: Math.max(line.b, right),
        lo,
        hi,
        paired: true,
      };
      matches = row;
    }
    for (const m of matches) used.add(m);
    result.push(best ?? line);
    used.add(line);
  }
  return result;
}

function typicalWidth(lines: Stroke[], span: number) {
  // Prefer widths supported by long runs on the plan, not the thickness of text.
  const main = lines.filter((l) => length(l) >= span * 0.12);
  const sample = main.length ? main : lines;
  const weight = (l: Stroke) =>
    length(l) * Math.sqrt(Math.min(thickness(l), 10));
  let target = sample.reduce((sum, l) => sum + weight(l), 0) * 0.68;
  for (const line of sample
    .slice()
    .sort((a, b) => thickness(a) - thickness(b))) {
    target -= weight(line);
    if (target <= 0) return thickness(line);
  }
  return 1;
}

function withoutFrame(lines: Stroke[], w: number, h: number) {
  const edges = lines.filter((l) => {
    const [width, height] = l.vertical ? [h, w] : [w, h];
    return (
      length(l) > 0.83 * width &&
      (l.lo < height * 0.065 || l.hi > height * 0.935)
    );
  });
  if (edges.length < 4) return lines;
  const inside = lines.filter((l) => !edges.includes(l));
  // A page border surrounds a separate drawing. Never remove a building
  // simply because its walls run along the edge of a tight crop.
  for (const vertical of [false, true]) {
    const size = vertical ? w : h;
    const near = edges.find(
      (l) => l.vertical === vertical && l.lo < size * 0.065,
    );
    const far = edges.find(
      (l) => l.vertical === vertical && l.hi > size * 0.935,
    );
    if (!near || !far) return lines;
    const cross = inside.filter(
      (l) => l.vertical !== vertical && length(l) > 0.22 * size,
    );
    if (
      cross.length < 2 ||
      cross.some((l) => l.a <= near.hi + 1 || l.b >= far.lo - 1)
    )
      return lines;
  }
  return inside;
}

function distance(a: number, b: number, c: number, d: number) {
  return Math.max(c - b, a - d, 0);
}

function relationship(a: Stroke, b: Stroke, limit: number, opening: number) {
  if (a.vertical === b.vertical) {
    const overlap = Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo);
    const gap = distance(a.a, a.b, b.a, b.b);
    // A doorway may connect separated runs, but only in the same wall
    // band. Otherwise a thin furniture rail can hitch onto an exterior wall.
    const width =
      gap > limit
        ? Math.max(thickness(a), thickness(b))
        : Math.min(thickness(a), thickness(b));
    return overlap >= 0.6 * width && gap <= opening;
  }
  return (
    distance(a.a, a.b, b.lo, b.hi) <= limit &&
    distance(b.a, b.b, a.lo, a.hi) <= limit
  );
}

function group(lines: Stroke[], limit: number, opening: number) {
  const parent = lines.map((_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < lines.length; i++)
    for (let j = 0; j < i; j++)
      if (relationship(lines[i], lines[j], limit, opening))
        parent[root(i)] = root(j);
  const groups = new Map<number, Stroke[]>();
  lines.forEach((line, i) => {
    const id = root(i);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(line);
  });
  return Array.from(groups.values())
    .map((members) => {
      let x = Infinity,
        y = Infinity,
        r = 0,
        b = 0,
        support = 0,
        horizontal = 0;
      for (const l of members) {
        const [u, v, w, h] = rect(l);
        x = Math.min(x, u);
        y = Math.min(y, v);
        r = Math.max(r, u + w);
        b = Math.max(b, v + h);
        support += length(l) * Math.sqrt(thickness(l));
        horizontal += Number(!l.vertical);
      }
      const both = horizontal > 0 && horizontal < members.length;
      const score = support * (both ? 1 : 0.28) * Math.sqrt((r - x) * (b - y));
      return { members, both, x, y, r, b, score };
    })
    .sort((a, b) => b.score - a.score);
}

function structural(
  lines: Stroke[],
  w: number,
  h: number,
  unit: number,
  limit: number,
) {
  const structuralLines = withoutFrame(lines, w, h);
  const cabinetry = new Set<Stroke>();
  // Repeated short dividers ending at a thin front parallel to a broad
  // wall describe fitted casework, not a sequence of tiny rooms.
  for (const front of structuralLines) {
    if (length(front) * unit < 1.55 || thickness(front) * unit > 0.09) continue;
    const back = structuralLines.find(
      (t) =>
        t.vertical === front.vertical &&
        thickness(t) >= thickness(front) * 1.8 &&
        Math.min(t.b, front.b) - Math.max(t.a, front.a) >
          0.75 * length(front) &&
        Math.abs(t.lo - front.lo) * unit < 1.05 &&
        Math.abs(t.lo - front.lo) * unit > 0.35,
    );
    if (!back) continue;
    const dividers = structuralLines.filter(
      (t) =>
        t.vertical !== front.vertical &&
        t.lo >= front.a - 2 &&
        t.hi <= front.b + 2 &&
        length(t) * unit < 1.18 &&
        Math.abs(t.a - Math.min(front.lo, back.lo)) * unit < 0.28 &&
        Math.abs(t.b - Math.max(front.hi, back.hi)) * unit < 0.28,
    );
    if (dividers.length >= 3) {
      cabinetry.add(front);
      dividers.forEach((t) => cabinetry.add(t));
    }
  }
  const core = structuralLines.filter((t) => !cabinetry.has(t));
  const span = Math.max(w, h),
    typical = typicalWidth(core, span);
  const substantial = (l: Stroke) => thickness(l) >= 0.45 * typical || l.paired;
  // Partitions may be a fraction of the perimeter width. Carry a thin
  // partition through a doorway only if its longer half meets a main wall.
  const secondary = core.filter((l) => {
    if (substantial(l) || thickness(l) < Math.max(2, 0.29 * typical))
      return false;
    // A fine line running just inside a thick parallel one is often a
    // cabinet front. It should not split off a corridor only 60 cm wide.
    return !core.some(
      (t) =>
        t.vertical === l.vertical &&
        substantial(t) &&
        Math.min(t.b, l.b) - Math.max(t.a, l.a) > length(l) * 0.7 &&
        Math.abs(t.lo - l.lo) * unit < 0.76,
    );
  });
  const partitions = secondary.filter(
    (l) =>
      length(l) > 0.13 * span &&
      core.some(
        (t) =>
          substantial(t) &&
          l.vertical !== t.vertical &&
          relationship(l, t, limit, limit),
      ),
  );
  const strong = core.filter(
    (l) =>
      substantial(l) ||
      (secondary.includes(l) &&
        partitions.some(
          (t) =>
            (l.vertical === t.vertical || length(l) > 0.08 * span) &&
            relationship(l, t, limit, Math.ceil(1.3 / unit)),
        )),
  );
  const groups = group(strong, limit, Math.ceil(2.45 / unit)),
    main = groups[0];
  if (!main?.both) return { lines: strong, typical };
  const kept = groups.filter((g) => {
    if (g === main) return true;
    const dx = g.r - g.x,
      dy = g.b - g.y;
    const inside =
      g.x >= main.x - limit &&
      g.r <= main.r + limit &&
      g.y >= main.y - limit &&
      g.b <= main.b + limit;
    const substantial = g.members.some((l) => thickness(l) >= typical * 0.7);
    // A pair of lines in an otherwise solid-wall plan is often a furniture
    // rail. Keep detached outlined rooms with a complete set of sides.
    if (
      g.members.every((l) => l.paired) &&
      (g.members.length < 4 || Math.min(dx, dy) * unit < 1.1)
    )
      return false;
    if (g.both) {
      if (dx * dy > 0.075 * w * h && Math.max(dx, dy) > 0.22 * span)
        return true;
      // A detached thin rectangle the size of a table is more useful as a
      // furnishing suggestion. Keep a masonry closet or a detached room.
      return (
        inside &&
        substantial &&
        ((typical >= 3 && Math.min(dx, dy) * unit > 0.85) ||
          Math.max(dx, dy) * unit > 2.65)
      );
    }
    return inside && substantial && Math.max(dx, dy) > 0.09 * span;
  });
  return { lines: kept.flatMap((g) => g.members), typical };
}

// Bridge only a supported continuation or a near-miss at a corner/T.
// Larger gaps, including doors, are left to the opening detector.
function bridge(a: Stroke, b: Stroke, fill: (r: Rect) => void) {
  if (a.vertical === b.vertical) {
    const start = Math.min(a.b, b.b),
      end = Math.max(a.a, b.a);
    if (start < end)
      fill(
        rect({
          ...a,
          a: start,
          b: end,
          lo: Math.max(a.lo, b.lo),
          hi: Math.min(a.hi, b.hi),
        }),
      );
    return;
  }
  function extend(x: Stroke, y: Stroke) {
    if (x.b <= y.lo) fill(rect({ ...x, a: x.b, b: y.hi }));
    if (x.a >= y.hi) fill(rect({ ...x, a: y.lo, b: x.a }));
  }
  extend(a, b);
  extend(b, a);
}

export function trace(
  ink: Uint8Array,
  w: number,
  h: number,
  metres: number,
  join: boolean,
  repair: boolean,
) {
  const unit = metres / w,
    span = Math.max(w, h);
  const min = Math.max(8, Math.round(Math.min(0.26 / unit, 0.03 * span)));
  const max = Math.min(
    Math.max(7, Math.round(0.56 / unit)),
    Math.ceil(span * 0.075),
  );
  const limit = Math.min(Math.floor(0.14 / unit), Math.round(0.012 * span));
  let lines = [
    ...scan(ink, w, h, false, min, max),
    ...scan(ink, w, h, true, min, max),
  ];
  const plan: Plan = { w, h, pixels: new Uint8Array(w * h) };
  const repairs: Rect[] = [];
  // Bound the quadratic neighbourhood checks on photos, dense hatches and grids.
  const crowded = lines.length > 650;
  if (crowded)
    lines = lines.sort((a, b) => length(b) - length(a)).slice(0, 650);
  const filtered = structural(
    join ? pairFaces(lines, unit) : lines,
    w,
    h,
    unit,
    limit,
  );
  const kept = filtered.lines;
  for (const line of kept) paint(plan, rect(line));
  const fill = (r: Rect) => {
    const [x, y, width, height] = r;
    for (let row = y; row < y + height; row++)
      for (let col = x; col < x + width; col++)
        if (!plan.pixels[row * w + col]) {
          paint(plan, r);
          repairs.push(r);
          return;
        }
  };
  let junctions = 0;
  let doubleCounted = 0,
    openings = 0;
  const connected = new Set<Stroke>();
  for (let i = 0; i < kept.length; i++)
    for (let j = 0; j < i; j++) {
      const a = kept[i],
        b = kept[j];
      if (
        a.vertical === b.vertical &&
        Math.min(a.hi, b.hi) > Math.max(a.lo, b.lo)
      ) {
        const gap = Math.max(a.a, b.a) - Math.min(a.b, b.b);
        if (gap < 0) doubleCounted -= gap;
        if (
          gap * unit >= 0.56 &&
          gap * unit <= 2.45 &&
          Math.abs(a.lo + a.hi - b.lo - b.hi) <=
            Math.max(2, filtered.typical * 0.7)
        )
          openings++;
      }
      if (!relationship(a, b, limit, limit)) continue;
      if (a.vertical !== b.vertical) junctions++;
      connected.add(a);
      connected.add(b);
      if (repair) bridge(a, b, fill);
    }
  const support = kept.reduce(
    (n, line) => n + length(line) * (connected.has(line) ? 1 : 0.35),
    0,
  );
  return {
    plan,
    repairs,
    crowded,
    support,
    junctions,
    openings,
    doubleCounted,
    typical: filtered.typical,
    inkArea: kept.reduce((n, l) => n + length(l) * thickness(l), 0),
    strokes: kept.length,
    paired: kept.filter((l) => l.paired).length,
  };
}

// A bay or chamfer can leave a long oblique stroke between axis-aligned
// walls. Fit the remaining ink by its principal axis, and keep only straight,
// narrow components touching the wall network. Never invent a diagonal from
// the distance between endpoints alone.
export function angledWalls(plan: Plan, ink: Uint8Array, typical: number) {
  const { w, h, pixels } = plan;
  const seen = pixels.slice(),
    queue = new Int32Array(ink.length);
  const span = Math.max(w, h),
    min = Math.max(16, span * 0.065);
  let found = 0;
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue;
    seen[start] = 1;
    let n = 1,
      sx = 0,
      sy = 0,
      xx = 0,
      yy = 0,
      xy = 0,
      x0 = w,
      x1 = 0,
      y0 = h,
      y1 = 0;
    queue[0] = start;
    for (let k = 0; k < n; k++) {
      const i = queue[k],
        x = i % w,
        y = Math.floor(i / w);
      sx += x;
      sy += y;
      xx += x * x;
      yy += y * y;
      xy += x * y;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
          const j = v * w + u;
          if (!seen[j] && ink[j]) {
            queue[n++] = j;
            seen[j] = 1;
          }
        }
    }
    const dx = x1 - x0,
      dy = y1 - y0;
    if (
      n < min * 0.68 ||
      Math.min(dx, dy) < Math.max(8, Math.max(dx, dy) * 0.21)
    )
      continue;
    const length = Math.hypot(dx, dy),
      width = n / length;
    if (
      length < min ||
      width < typical * 0.43 ||
      width > typical * 1.85 + 1 ||
      width > length * 0.25
    )
      continue;
    const vx = (xx - (sx * sx) / n) / n,
      vy = (yy - (sy * sy) / n) / n,
      cov = (xy - (sx * sy) / n) / n;
    const deviation = Math.sqrt(
      Math.max(0, (vx + vy - Math.hypot(vx - vy, 2 * cov)) / 2),
    );
    if (deviation > width * 0.42 + 0.3 || cov * cov < 0.81 * vx * vy) continue;
    function attached(x: number, y: number) {
      const radius = Math.ceil(width * 0.8) + 2;
      for (
        let v = Math.max(0, y - radius);
        v <= Math.min(h - 1, y + radius);
        v++
      )
        for (
          let u = Math.max(0, x - radius);
          u <= Math.min(w - 1, x + radius);
          u++
        )
          if (pixels[v * w + u]) return true;
      return false;
    }
    const ends =
      Number(attached(x0, cov > 0 ? y0 : y1)) +
      Number(attached(x1, cov > 0 ? y1 : y0));
    if (!ends || (ends === 1 && width < Math.max(2, typical * 0.78))) continue;
    for (let k = 0; k < n; k++) pixels[queue[k]] = 1;
    found++;
  }
  return found;
}
// Repeated, evenly spaced treads are a stronger clue than the outer box of
// a stair, which often shares a line with a landing or a door swing.
export function stairFlights(
  ink: Uint8Array,
  plan: Plan,
  metres: number,
  inside: Uint8Array,
) {
  const { w, h, pixels } = plan,
    unit = metres / w;
  const min = Math.max(10, Math.floor(0.58 / unit)),
    max = Math.max(2, Math.ceil(0.065 / unit));
  const flights: Rect[] = [];
  for (const vertical of [false, true]) {
    const runs = scan(ink, w, h, vertical, min, max).filter(
      (l) => length(l) * unit <= 1.9,
    );
    if (runs.length > 500) continue;
    const used = new Set<Stroke>();
    for (const l of runs) {
      if (used.has(l)) continue;
      const tolerance = Math.max(2, length(l) * 0.07);
      const tracks = runs
        .filter(
          (s) =>
            !used.has(s) &&
            Math.abs(l.a - s.a) < tolerance &&
            Math.abs(l.b - s.b) < tolerance,
        )
        .sort((a, b) => a.lo - b.lo);
      if (tracks.length < 6) continue;
      const gaps = tracks
        .slice(1)
        .map((t, i) => t.lo - tracks[i].lo)
        .sort((a, b) => a - b);
      const spacing = gaps[Math.floor(gaps.length / 2)];
      if (
        spacing * unit < 0.115 ||
        spacing * unit > 0.41 ||
        gaps.filter((g) => Math.abs(g - spacing) <= Math.max(1, spacing * 0.2))
          .length <
          gaps.length * 0.75
      )
        continue;
      const first = tracks[0],
        last = tracks[tracks.length - 1];
      const span = last.hi - first.lo;
      if (
        span * unit < 1.25 ||
        span * unit > 5.8 ||
        span / length(l) < 1.55 ||
        span / length(l) > 5.6 ||
        span > tracks.length * spacing * 1.22
      )
        continue;
      const box = rect({ ...first, hi: last.hi });
      const [x, y, a, b] = box;
      let blocked = 0;
      for (let v = y; v < y + b; v++)
        for (let u = x; u < x + a; u++)
          if (!inside[v * w + u] || pixels[v * w + u]) blocked++;
      if (blocked > a * b * 0.02) continue;
      flights.push(box);
      tracks.forEach((t) => used.add(t));
    }
  }
  return flights;
}
