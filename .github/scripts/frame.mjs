// Puts the snk animation on a rounded card with padding, so the snake
// never looks like it leaves the picture. Usage: node frame.mjs file.svg "#bg" "#border"
import { readFileSync, writeFileSync } from "node:fs";

const [file, bg, border] = process.argv.slice(2);
const pad = 20;
let svg = readFileSync(file, "utf8");

const m = svg.match(/viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/);
if (!m) throw new Error("viewBox not found in " + file);
const [x, y, w, h] = m.slice(1).map(Number);
const nx = x - pad, ny = y - pad, nw = w + pad * 2, nh = h + pad * 2;

svg = svg.replace(m[0], `viewBox="${nx} ${ny} ${nw} ${nh}"`);
svg = svg.replace(/(<svg[^>]*?)width="[\d.]+" height="[\d.]+"/, `$1width="${nw}" height="${nh}"`);
const card = `<rect x="${nx + 0.5}" y="${ny + 0.5}" width="${nw - 1}" height="${nh - 1}" rx="14" fill="${bg}" stroke="${border}"/>`;
svg = svg.replace(/(<svg[^>]*>)/, `$1${card}`);
writeFileSync(file, svg);
