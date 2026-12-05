// Smallest check that fails if the snake route is broken: node snake.test.mjs
import assert from "node:assert";
import { planWander, loopProblem } from "./snake.mjs";

const fakeWeeks = (w) =>
  Array.from({ length: w }, () =>
    Array.from({ length: 7 }, (_, weekday) => ({ weekday, level: Math.random() < 0.55 ? 1 + Math.floor(Math.random() * 4) : 0 })),
  );

for (const w of [51, 52, 53, 54]) {
  for (let run = 0; run < 5; run++) {
    const { path, eats } = planWander(fakeWeeks(w));
    assert.equal(loopProblem(path, w), null, `w=${w}: ${loopProblem(path, w)}`);
    const cols = path.map((id) => Math.floor(id / 7));
    const spread = (Math.max(...cols) - Math.min(...cols)) / w;
    assert.ok(spread > 0.5, `w=${w}: the snake stays in one corner (${spread.toFixed(2)})`);
    assert.ok(eats.size > 50, `w=${w}: the snake eats almost nothing`);
  }
  console.log(`w=${w}: routes ok`);
}

// the snake must be able to turn around and eat food again, not only sweep one way
let reversals = 0;
for (let run = 0; run < 5; run++) {
  const { path } = planWander(fakeWeeks(53));
  const cols = path.map((id) => Math.floor(id / 7));
  for (let k = 40; k < cols.length; k++) if (Math.sign(cols[k] - cols[k - 40]) !== Math.sign(cols[k - 40] - (cols[k - 80] ?? cols[k - 40]))) reversals++;
}
assert.ok(reversals > 0, "the snake never turns around");
console.log("turns around: ok");

// the greener a day, the more the snake spends time on it
{
  const w = 53;
  const stepsPerLevel = [0, 0, 0, 0, 0], cellsPerLevel = [0, 0, 0, 0, 0];
  for (let run = 0; run < 8; run++) {
    const weeks = fakeWeeks(w);
    const { path } = planWander(weeks);
    const visits = new Map();
    for (const id of path) visits.set(id, (visits.get(id) || 0) + 1);
    weeks.forEach((days, c) => days.forEach((d) => {
      cellsPerLevel[d.level]++;
      stepsPerLevel[d.level] += visits.get(c * 7 + d.weekday) || 0;
    }));
  }
  const rate = (l) => stepsPerLevel[l] / cellsPerLevel[l];
  assert.ok(rate(4) > rate(1) * 1.3, `bright days are not preferred: level 4 ${rate(4).toFixed(2)} vs level 1 ${rate(1).toFixed(2)} visits per cell`);
  console.log(`visits per cell by level: ${[0, 1, 2, 3, 4].map((l) => rate(l).toFixed(2)).join(", ")}`);
}
