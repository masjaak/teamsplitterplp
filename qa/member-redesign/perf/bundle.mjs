// Bundle report for a built dist/client. Usage: node bundle.mjs <dist/client>
import { readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
const root = process.argv[2];
const html = readFileSync(join(root, "_shell.html"), "utf8");
const initial = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const size = (f) => { const b = readFileSync(join(root, f)); return { raw: b.length, gz: gzipSync(b).length }; };
const sum = (fs) => fs.map(size).reduce((a, s) => ({ raw: a.raw + s.raw, gz: a.gz + s.gz }), { raw: 0, gz: 0 });
const all = readdirSync(join(root, "assets")).filter((f) => f.endsWith(".js")).map((f) => "assets/" + f);
const css = readdirSync(join(root, "assets")).filter((f) => f.endsWith(".css")).map((f) => "assets/" + f);
const big = all.map((f) => ({ f, ...size(f) })).sort((a, b) => b.gz - a.gz).slice(0, 12);
const has = (re) => all.filter((f) => re.test(readFileSync(join(root, f), "utf8"))).length;
console.log(JSON.stringify({
  initialFiles: initial.length, initial: sum([...new Set(initial)]),
  allJs: sum(all), jsFiles: all.length, css: sum(css),
  chunksWithLucide: has(/lucide/), chunksWithPhosphor: has(/phosphor|IconBase|weights/),
  largest: big.map(({ f, raw, gz }) => `${f.replace(/-[\w-]{8}\.js$/, "")} ${raw}/${gz}`),
}, null, 1));
