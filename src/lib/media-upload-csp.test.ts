import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Regression (2026-11-30): connect-src lacked the R2 media Worker, so the browser blocked every
// signed upload POST (squad logo "Upload gambar gagal"); reads worked because img-src allows https:.
const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as {
  headers: Array<{ headers: Array<{ key: string; value: string }> }>;
};
const csp = vercel.headers[0].headers.find((h) => h.key === "Content-Security-Policy")!.value;
const connectSrc = csp.split(";").find((part) => part.trim().startsWith("connect-src "))!;

it.each(["plp-media-prod", "plp-media-dev"])("allows uploads to the %s Worker", (worker) => {
  expect(connectSrc.split(/\s+/)).toContain(`https://${worker}.palevvi-bfg.workers.dev`);
});
