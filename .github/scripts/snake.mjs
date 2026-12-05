// Endless contribution snake with a mind of its own.
// The snake hunts contributions: it picks a random one that is lit, walks there by a
// randomly chosen shortest route, eats it, and picks the next. Eaten contributions
// grow back after a while, so it can turn around and eat the new ones. The walk is
// closed into a loop (the last steps lead back to the first), so the animation has
// no start and no end.
// Usage in CI:  GH_TOKEN=... GH_USER=name node snake.mjs dist
import { mkdirSync, writeFileSync } from "node:fs";

const ROWS = 7;
const CELL = 12;
const PITCH = 16;
const PAD = 24;
const STEP_S = 0.08; // seconds per cell
const REGROW_S = 12; // an eaten contribution comes back after this many seconds
const SNAKE_LEN = 7;
const WALK_STEPS = 3200; // ~4 minutes of hunting (many different "laps") before the loop is closed

const THEMES = {
  dark: {
    file: "snake-dark.svg",
    bg: "#0b1020",
    border: "#ffffff22",
    levels: ["#161b22", "#01311f", "#034525", "#0f6d31", "#00c647"],
    snake: "#2dd4bf",
  },
  light: {
    file: "snake.svg",
    bg: "#f6f8fa",
    border: "#d0d7de",
    levels: ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"],
    snake: "#0d9488",
  },
};

const LEVEL = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const REGROW_STEPS = Math.round(REGROW_S / STEP_S);
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Cells are numbered column * 7 + row. */
const cellId = (c, r) => c * ROWS + r;
const cellCol = (id) => Math.floor(id / ROWS);
const cellRow = (id) => id % ROWS;

/** Which cells hold a contribution at the start: cell id -> level (1..4). */
export function foodOf(weeks) {
  const food = new Map();
  weeks.forEach((days, c) => days.forEach((d) => d.level > 0 && food.set(cellId(c, d.weekday), d.level)));
  return food;
}

// How much the snake wants a cell: the greener it is (more deploys that day), the more it wants it.
const APPETITE = [0, 1, 6, 36, 216];
// ...and a far cell is less tempting than a near one.
const appetite = (level, distance) => APPETITE[level] / (1 + distance / 20);

/** A loop is valid if neighbours are adjacent and the body never meets itself. */
export function loopProblem(path, w) {
  const N = path.length;
  for (let k = 0; k < N; k++) {
    const a = path[k], b = path[(k + 1) % N];
    if (Math.abs(cellCol(a) - cellCol(b)) + Math.abs(cellRow(a) - cellRow(b)) !== 1) return `gap after step ${k}`;
    if (cellCol(a) >= w) return `step ${k} is outside the grid`;
    for (let d = 1; d < SNAKE_LEN; d++) if (path[(k - d + N) % N] === a) return `body meets itself at step ${k}`;
  }
  return null;
}

function neighbours(id, w) {
  const out = [];
  for (const [dc, dr] of DIRS) {
    const c = cellCol(id) + dc, r = cellRow(id) + dr;
    if (c >= 0 && c < w && r >= 0 && r < ROWS) out.push(cellId(c, r));
  }
  return out;
}

/** Cost of walking to `from` from every cell, over free cells only. A cell may cost less than 1 (greener = cheaper). */
function distances(from, w, blocked = new Set(), cost = () => 1) {
  const dist = new Float64Array(w * ROWS).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const m = queue[i];
    for (const n of neighbours(m, w)) {
      const d = dist[m] + cost(m);
      if (!blocked.has(n) && (dist[n] === -1 || d < dist[n] - 1e-9)) {
        dist[n] = d;
        queue.push(n);
      }
    }
  }
  return dist;
}

// Walking over a green day is "cheaper", so the snake likes to cross the bright places on its way.
const STEP_COST = [1, 0.9, 0.7, 0.5, 0.3];

const pick = (list, rand) => list[Math.floor(rand() * list.length)];

function tryWalk(w, food, rand) {
  const cells = w * ROWS;
  const regrowAt = new Float64Array(cells); // step at which a cell is lit again
  for (let i = 0; i < cells; i++) regrowAt[i] = food.has(i) ? 0 : Infinity;

  const foodList = [...food.keys()];
  const start = foodList.length ? pick(foodList, rand) : cellId(Math.floor(w / 2), 3);
  const p = [start];
  if (regrowAt[start] === 0) regrowAt[start] = REGROW_STEPS;

  let target = -1, dist = null, lastDir = null;
  for (let step = 1; step <= WALK_STEPS; step++) {
    const head = p[p.length - 1];
    if (target === -1 || target === head || regrowAt[target] > step) {
      const lit = [];
      for (let i = 0; i < cells; i++) if (regrowAt[i] <= step && i !== head) lit.push(i);
      if (!lit.length) target = cellId(Math.floor(rand() * w), Math.floor(rand() * ROWS));
      else {
        // random choice, but the greenest (and nearest) cells are far more likely
        const manhattan = (i) => Math.abs(cellCol(i) - cellCol(head)) + Math.abs(cellRow(i) - cellRow(head));
        const weights = lit.map((i) => appetite(food.get(i), manhattan(i)));
        let roll = rand() * weights.reduce((a, b) => a + b, 0);
        target = lit[lit.length - 1];
        for (let k = 0; k < lit.length; k++) {
          roll -= weights[k];
          if (roll <= 0) { target = lit[k]; break; }
        }
      }
      dist = distances(target, w, new Set(), (i) => STEP_COST[food.get(i) || 0]);
    }

    const blocked = new Set(p.slice(-(SNAKE_LEN - 1)));
    if (step > WALK_STEPS - 3 * SNAKE_LEN) for (const x of p.slice(0, SNAKE_LEN)) blocked.add(x);
    const free = neighbours(head, w).filter((n) => !blocked.has(n));
    if (!free.length) return null;

    const score = (n) => STEP_COST[food.get(n) || 0] + dist[n];
    const best = Math.min(...free.map(score));
    let options = free.filter((n) => score(n) <= best + 0.35);
    if (rand() < 0.1) options = free; // now and then wander off the shortest way
    const straight = options.filter((n) => lastDir && cellCol(n) - cellCol(head) === lastDir[0] && cellRow(n) - cellRow(head) === lastDir[1]);
    const next = straight.length && rand() < 0.4 ? straight[0] : pick(options, rand);

    lastDir = [cellCol(next) - cellCol(head), cellRow(next) - cellRow(head)];
    p.push(next);
    if (regrowAt[next] <= step) regrowAt[next] = step + REGROW_STEPS;
  }

  // lead the snake back to where it started, so the loop closes smoothly
  const first = new Set(p.slice(0, SNAKE_LEN));
  const blocked = new Set([...p.slice(-(SNAKE_LEN - 1)), ...first]);
  const head = p[p.length - 1];
  blocked.delete(head);
  const goals = neighbours(p[0], w).filter((g) => !first.has(g));
  const d = distances(head, w, blocked);
  const reachable = goals.filter((g) => d[g] >= 0);
  if (!reachable.length) return null;
  const nearest = Math.min(...reachable.map((g) => d[g]));
  let cur = pick(reachable.filter((g) => d[g] === nearest), rand);
  const back = [];
  while (cur !== head) {
    back.push(cur);
    cur = pick(neighbours(cur, w).filter((n) => d[n] === d[cur] - 1), rand);
  }
  return p.concat(back.reverse());
}

/** Plan the whole animation: the route and when each contribution is eaten. */
export function planWander(weeks, rand = Math.random) {
  const w = weeks.length;
  const food = foodOf(weeks);
  for (let attempt = 0; attempt < 300; attempt++) {
    const path = tryWalk(w, food, rand);
    if (path && !loopProblem(path, w)) return { path, eats: eatSteps(path, food) };
  }
  throw new Error("could not plan a snake route");
}

/** For every contribution: at which steps of the loop it is eaten (steady state). */
function eatSteps(path, food) {
  const N = path.length;
  const regrowAt = new Map([...food.keys()].map((id) => [id, 0]));
  const eats = new Map();
  for (let lap = 0; lap < 3; lap++) {
    for (let k = 0; k < N; k++) {
      const id = path[k], t = lap * N + k;
      if (food.has(id) && regrowAt.get(id) <= t) {
        regrowAt.set(id, t + REGROW_STEPS);
        if (lap === 2) eats.set(id, [...(eats.get(id) || []), k]);
      }
    }
  }
  return eats;
}

const f = (n) => +n.toFixed(3);

/** CSS keyframes that blank a cell after it is eaten and light it again later. */
function cellFrames(ks, N) {
  const empty = [];
  for (const k of ks) {
    const e = k + REGROW_STEPS;
    if (e <= N) empty.push([k, e]);
    else empty.push([k, N], [0, e - N]);
  }
  empty.sort((a, b) => a[0] - b[0]);
  const pct = (t) => f((t / N) * 100);
  const startsEmpty = empty.length && empty[0][0] === 0;
  let out = `0%{fill:var(${startsEmpty ? "--ce" : "--col"})}`;
  for (const [s, e] of empty) {
    if (s > 0) out += `${f(pct(s) - 0.01)}%{fill:var(--col)}${pct(s)}%{fill:var(--ce)}`;
    if (e < N) out += `${f(pct(e) - 0.01)}%{fill:var(--ce)}${pct(e)}%{fill:var(--col)}`;
  }
  const endsEmpty = empty.length && empty[empty.length - 1][1] >= N;
  return out + `100%{fill:var(${endsEmpty ? "--ce" : "--col"})}`;
}

export function render(weeks, theme, plan) {
  const w = weeks.length;
  const { path: ids, eats } = plan;
  const path = ids.map((id) => [cellCol(id), cellRow(id)]);
  const N = path.length;
  const T = f(N * STEP_S);

  const gridW = w * PITCH - (PITCH - CELL);
  const gridH = ROWS * PITCH - (PITCH - CELL);
  const vbX = -PAD, vbY = -PAD, vbW = gridW + PAD * 2, vbH = gridH + PAD * 2;

  let css = `:root{--ce:${theme.levels[0]}}`;
  css += `.c{width:${CELL}px;height:${CELL}px;rx:2px;shape-rendering:geometricPrecision}`;

  let cells = "";
  let n = 0;
  for (let c = 0; c < w; c++) {
    for (const day of weeks[c]) {
      const r = day.weekday;
      const color = theme.levels[day.level];
      const x = c * PITCH, y = r * PITCH;
      const ks = eats.get(cellId(c, r));
      if (day.level > 0 && ks) {
        css += `@keyframes c${n}{${cellFrames(ks, N)}}`;
        cells += `<rect class="c" x="${x}" y="${y}" style="--col:${color};fill:${color};animation:c${n} ${T}s linear infinite"/>`;
        n++;
      } else {
        cells += `<rect class="c" x="${x}" y="${y}" fill="${color}"/>`;
      }
    }
  }

  // direction change at path index j (cyclic)?
  const dir = (a, b) => [b[0] - a[0], b[1] - a[1]].join();
  const isCorner = (j) => dir(path[(j - 1 + N) % N], path[j]) !== dir(path[j], path[(j + 1) % N]);

  let segs = "";
  for (let i = 0; i < SNAKE_LEN; i++) {
    const size = f(CELL - (i * (CELL - 7)) / (SNAKE_LEN - 1));
    const off = (CELL - size) / 2;
    const frames = [];
    for (let k = 0; k <= N; k++) {
      const j = (((k - i) % N) + N) % N;
      if (k === 0 || k === N || isCorner(j)) {
        const [c, r] = path[j];
        frames.push(`${f((k / N) * 100)}%{transform:translate(${f(c * PITCH + off)}px,${f(r * PITCH + off)}px)}`);
      }
    }
    css += `@keyframes s${i}{${frames.join("")}}`;
    css += `.s${i}{width:${size}px;height:${size}px;rx:${f(size / 3)}px;fill:${theme.snake};animation:s${i} ${T}s linear infinite}`;
    segs = `<rect class="s${i}"/>` + segs; // tail first, so the head stays on top
  }

  return (
    `<svg viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${vbW}" height="${vbH}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect x="${vbX + 0.5}" y="${vbY + 0.5}" width="${vbW - 1}" height="${vbH - 1}" rx="14" fill="${theme.bg}" stroke="${theme.border}"/>` +
    `<style>${css}</style>${cells}${segs}</svg>`
  );
}

export async function fetchWeeks(user, token) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-snake" },
    body: JSON.stringify({
      query: `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{weeks{contributionDays{contributionLevel weekday}}}}}}`,
      variables: { login: user },
    }),
  });
  const json = await res.json();
  const weeks = json?.data?.user?.contributionsCollection?.contributionCalendar?.weeks;
  if (!weeks) throw new Error("No calendar in response: " + JSON.stringify(json).slice(0, 300));
  return weeks.map((wk) => wk.contributionDays.map((d) => ({ weekday: d.weekday, level: LEVEL[d.contributionLevel] ?? 0 })));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll("\\", "/").split("/").pop())) {
  const out = process.argv[2] || "dist";
  const { GH_TOKEN, GH_USER } = process.env;
  if (!GH_TOKEN || !GH_USER) throw new Error("GH_TOKEN and GH_USER are required");
  const weeks = await fetchWeeks(GH_USER, GH_TOKEN);
  const plan = planWander(weeks); // one route, shared by the dark and light pictures
  mkdirSync(out, { recursive: true });
  for (const t of Object.values(THEMES)) writeFileSync(`${out}/${t.file}`, render(weeks, t, plan));
  console.log(`weeks=${weeks.length}, steps=${plan.path.length}, wrote ${Object.keys(THEMES).length} files to ${out}`);
}
