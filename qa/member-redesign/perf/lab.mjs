// Lab startup timing for a built dist/client. Usage: node lab.mjs <dist/client> <path> <runs>
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { chromium } from "playwright";
const [root, path, runs = "7"] = process.argv.slice(2);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json" };
const server = createServer((req, res) => {
  let f = join(root, decodeURIComponent(req.url.split("?")[0]));
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(root, "_shell.html");
  res.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" });
  res.end(readFileSync(f));
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch();
const results = [];
for (let i = 0; i < Number(runs); i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8 * 10, uploadThroughput: 750e3 / 8 * 10 });
  await page.goto(`http://localhost:${port}${path}`, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
    const scripts = performance.getEntriesByType("resource").filter((r) => r.initiatorType === "script");
    return { domContentLoaded: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, fcp, jsBytes: scripts.reduce((a, r) => a + (r.transferSize || r.encodedBodySize), 0) };
  });
  const perf = await cdp.send("Performance.enable").then(() => cdp.send("Performance.getMetrics"));
  const get = (n) => perf.metrics.find((x) => x.name === n)?.value;
  results.push({ ...m, scriptDurationMs: get("ScriptDuration") * 1000, taskDurationMs: get("TaskDuration") * 1000 });
  await ctx.close();
}
await browser.close(); server.close();
const med = (k) => { const v = results.map((r) => r[k]).filter((x) => x != null).sort((a, b) => a - b); return Math.round(v[Math.floor(v.length / 2)]); };
console.log(JSON.stringify({ path, runs: results.length, median: Object.fromEntries(Object.keys(results[0]).map((k) => [k, med(k)])) }));
