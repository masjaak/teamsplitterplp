import { describe, expect, it, vi } from "vitest";
import worker, { sign } from "./worker.mjs";

const KEY = "test-signing-key";
function bucket() {
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  return {
    objects,
    async get(key: string) {
      const o = objects.get(key);
      return o ? { body: o.body, size: o.body.length, httpMetadata: { contentType: o.contentType }, httpEtag: '"e"' } : null;
    },
    async put(key: string, body: ArrayBuffer, opts: { httpMetadata: { contentType: string } }) {
      objects.set(key, { body: new Uint8Array(body), contentType: opts.httpMetadata.contentType });
    },
    async delete(key: string) {
      objects.delete(key);
    },
  };
}
const ID = "kg201qvpgkjay8z44h0h3ttk518abs7s";

async function env(register = vi.fn(async () => new Response(JSON.stringify({ status: "success" })))) {
  return { MEDIA: bucket(), SIGNING_KEY: KEY, RUNTIME_URL: "https://runtime.test/functions/v1/plp-runtime", register };
}
const fetchVia = (e: Awaited<ReturnType<typeof env>>) => {
  vi.stubGlobal("fetch", e.register);
  return (req: Request) => worker.fetch(req, e);
};

describe("plp-media worker", () => {
  it("uploads with a valid token, registers metadata, then serves the signed URL", async () => {
    const e = await env();
    const run = fetchVia(e);
    const exp = Date.now() + 60_000;
    const sig = await sign(KEY, `upload|${ID}|${exp}`);
    const up = await run(new Request(`https://m.test/upload/${ID}?exp=${exp}&sig=${sig}`, {
      method: "POST", headers: { "Content-Type": "image/webp" }, body: new Uint8Array([1, 2, 3]),
    }));
    expect(up.status).toBe(200);
    expect(await up.json()).toEqual({ storageId: ID });
    expect(e.MEDIA.objects.get(`convex/${ID}`)?.contentType).toBe("image/webp");
    const registered = JSON.parse((e.register.mock.calls[0][1] as RequestInit).body as string);
    expect(registered).toMatchObject({ kind: "registerUpload", storageId: ID, size: 3, contentType: "image/webp", exp, sig });

    const get = await run(new Request(`https://m.test/${ID}?sig=${await sign(KEY, `get|${ID}`)}`));
    expect(get.status).toBe(200);
    expect(get.headers.get("Content-Type")).toBe("image/webp");
    // A storage id never changes content (new upload = new id), so browsers may keep it a year.
    expect(get.headers.get("Cache-Control")).toBe("public,max-age=31536000,immutable");
  });

  it("rejects forged, expired, oversized and non-image uploads without writing", async () => {
    const e = await env();
    const run = fetchVia(e);
    const exp = Date.now() + 60_000;
    const good = await sign(KEY, `upload|${ID}|${exp}`);
    const post = (url: string, type = "image/png", size = 3) =>
      run(new Request(url, { method: "POST", headers: { "Content-Type": type }, body: new Uint8Array(size) }));
    expect((await post(`https://m.test/upload/${ID}?exp=${exp}&sig=bad`)).status).toBe(403);
    const past = Date.now() - 1;
    expect((await post(`https://m.test/upload/${ID}?exp=${past}&sig=${await sign(KEY, `upload|${ID}|${past}`)}`)).status).toBe(403);
    expect((await post(`https://m.test/upload/${ID}?exp=${exp}&sig=${good}`, "text/html")).status).toBe(415);
    expect((await post(`https://m.test/upload/${ID}?exp=${exp}&sig=${good}`, "image/png", 10 * 1024 * 1024 + 1)).status).toBe(413);
    expect(e.MEDIA.objects.size).toBe(0);
  });

  it("refuses unsigned reads and allows signed deletes only", async () => {
    const e = await env();
    const run = fetchVia(e);
    e.MEDIA.objects.set(`convex/${ID}`, { body: new Uint8Array([1]), contentType: "image/png" });
    expect((await run(new Request(`https://m.test/${ID}`))).status).toBe(404);
    expect((await run(new Request(`https://m.test/${ID}?sig=${await sign(KEY, `get|other`)}`))).status).toBe(404);
    const exp = Date.now() + 60_000;
    expect((await run(new Request(`https://m.test/${ID}?exp=${exp}&sig=bad`, { method: "DELETE" }))).status).toBe(403);
    const del = await run(new Request(`https://m.test/${ID}?exp=${exp}&sig=${await sign(KEY, `delete|${ID}|${exp}`)}`, { method: "DELETE" }));
    expect(del.status).toBe(204);
    expect(e.MEDIA.objects.size).toBe(0);
  });

  it("deletes the uploaded object when metadata registration fails", async () => {
    const e = await env(vi.fn(async () => new Response("{}", { status: 500 })));
    const run = fetchVia(e);
    const exp = Date.now() + 60_000;
    const res = await run(new Request(`https://m.test/upload/${ID}?exp=${exp}&sig=${await sign(KEY, `upload|${ID}|${exp}`)}`, {
      method: "POST", headers: { "Content-Type": "image/png" }, body: new Uint8Array([1]),
    }));
    expect(res.status).toBe(502);
    expect(e.MEDIA.objects.size).toBe(0);
  });

  it("registers production uploads with the live Vercel runtime, not the retired Supabase one", async () => {
    // Regression: after the 2026-12-06 Neon cutover every upload failed registration (Supabase 402).
    const { readFileSync } = await import("node:fs");
    const toml = readFileSync(new URL("./wrangler.toml", import.meta.url), "utf8");
    const production = toml.slice(toml.indexOf("[env.production]"));
    expect(production).toContain('RUNTIME_URL = "https://pakloginpak.web.id/api/plp-runtime"');
  });
});
