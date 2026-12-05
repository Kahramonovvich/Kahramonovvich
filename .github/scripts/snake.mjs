// Endless contribution snake.
// The snake runs a closed loop over the whole contribution grid, so there is no
// start and no end. Every contribution it passes is eaten and grows back later.
// Usage in CI:  GH_TOKEN=... GH_USER=name node snake.mjs dist
import { mkdirSync, writeFileSync } from "node:fs";

const ROWS = 7;
const CELL = 12;
const PITCH = 16;
const PAD = 24;
const STEP_S = 0.08; // seconds per cell
const REGROW_S = 12; // an eaten contribution comes back after this many seconds
const SNAKE_LEN = 7;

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

/** Closed loop over a grid of `w` weeks x 7 days: [[col,row], ...]. */
export function loopPath(w) {
  const p = [];
  const zigTo = w % 2 === 0 ? w - 1 : w - 3;
  for (let c = 0; c <= zigTo; c++) {
    if (c % 2 === 0) for (let r = 1; r < ROWS; r++) p.push([c, r]);
    else for (let r = ROWS - 1; r >= 1; r--) p.push([c, r]);
  }
  if (w % 2 === 0) {
    for (let c = w - 1; c >= 0; c--) p.push([c, 0]);
  } else {
    // last two columns as a 2-wide block, then back along the top row
    const a = w - 2, b = w - 1;
    p.push([a, 6], [b, 6], [b, 5], [a, 5], [a, 4], [b, 4], [b, 3], [a, 3], [a, 2], [b, 2], [b, 1], [b, 0]);
    for (let c = a; c >= 0; c--) p.push([c, 0]);
  }
  return p;
}

const f = (n) => +n.toFixed(3);

export function render(weeks, theme) {
  const w = weeks.length;
  const path = loopPath(w);
  const N = path.length;
  const T = f(N * STEP_S);
  const regrowPct = f((REGROW_S / T) * 100);

  const gridW = w * PITCH - (PITCH - CELL);
  const gridH = ROWS * PITCH - (PITCH - CELL);
  const vbX = -PAD, vbY = -PAD, vbW = gridW + PAD * 2, vbH = gridH + PAD * 2;

  const visitStep = new Map(path.map(([c, r], i) => [c + "," + r, i]));

  let css = `:root{--ce:${theme.levels[0]}}`;
  css += `.c{width:${CELL}px;height:${CELL}px;rx:2px;shape-rendering:geometricPrecision}`;
  css += `.e{animation:e ${T}s linear infinite}`;
  css += `@keyframes e{0%,${regrowPct}%{fill:var(--ce)}${f(regrowPct + 0.01)}%,100%{fill:var(--col)}}`;

  let cells = "";
  for (let c = 0; c < w; c++) {
    for (const day of weeks[c]) {
      const r = day.weekday;
      const lvl = day.level;
      const color = theme.levels[lvl];
      const x = c * PITCH, y = r * PITCH;
      const step = visitStep.get(c + "," + r);
      if (lvl > 0 && step !== undefined) {
        cells += `<rect class="c e" x="${x}" y="${y}" style="--col:${color};fill:${color};animation-delay:${f(step * STEP_S)}s"/>`;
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
    segs += `<rect class="s${i}"/>`;
  }
  // draw the tail first so the head stays on top
  segs = segs.split("<rect").slice(1).reverse().map((s) => "<rect" + s).join("");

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
  mkdirSync(out, { recursive: true });
  for (const t of Object.values(THEMES)) writeFileSync(`${out}/${t.file}`, render(weeks, t));
  console.log(`weeks=${weeks.length}, wrote ${Object.keys(THEMES).length} files to ${out}`);
}
