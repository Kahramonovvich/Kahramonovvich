// Smallest check that fails if the loop is broken: node snake.test.mjs
import assert from "node:assert";
import { randomLoop } from "./snake.mjs";

for (const w of [51, 52, 53, 54]) {
  for (let run = 0; run < 3; run++) {
    const p = randomLoop(w);
    const seen = new Set(p.map((x) => x.join()));
    assert.equal(seen.size, p.length, `w=${w}: a cell is visited twice`);
    assert.equal(p.length, w * 7 - ((w * 7) % 2), `w=${w}: loop does not cover the grid`);
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      assert.equal(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), 1, `w=${w}: gap between step ${i} and ${i + 1}`);
    }
    assert.ok(p.every(([c, r]) => c >= 0 && c < w && r >= 0 && r < 7), `w=${w}: out of grid`);
  }
  console.log(`w=${w}: random closed loops ok`);
}
