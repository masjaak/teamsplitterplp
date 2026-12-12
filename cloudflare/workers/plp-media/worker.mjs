/**
 * PLP media on private R2 (convex/<storageId>), replacing Convex file storage.
 * Reads need a stable HMAC capability URL from plp-runtime (as Convex getUrl did);
 * uploads and deletes need short-lived HMAC tokens. No R2 credentials leave Cloudflare.
 */
const MAX_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
const ID = /^[0-9a-hjkmnp-tv-z]{31,37}$/;
const base = {
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "Access-Control-Allow-Origin": "*",
};

export async function sign(key, message) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(message)));
  return btoa(String.fromCharCode(...mac)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function verified(key, message, sig) {
  if (!sig) return false;
  const expected = await sign(key, message);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

const reply = (status, body = null, headers = {}) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...base, ...(body === null ? {} : { "Content-Type": "application/json" }), ...headers },
  });

async function upload(request, env, id, url) {
  const exp = Number(url.searchParams.get("exp"));
  const sig = url.searchParams.get("sig");
  if (!(exp > Date.now()) || !(await verified(env.SIGNING_KEY, `upload|${id}|${exp}`, sig))) return reply(403);
  const contentType = (request.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  if (!IMAGE_TYPES.has(contentType)) return reply(415, { error: "Only images can be uploaded." });
  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return reply(413, { error: "File exceeds 10 MB." });
  const sha256 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", body))));
  const key = `convex/${id}`;
  await env.MEDIA.put(key, body, { httpMetadata: { contentType } });
  // The runtime re-verifies the same token before it records `_storage` metadata.
  const registered = await fetch(env.RUNTIME_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "registerUpload", storageId: id, exp, sig, size: body.byteLength, sha256, contentType }),
  }).catch(() => null);
  if (!registered?.ok) {
    await env.MEDIA.delete(key);
    return reply(502, { error: "Upload could not be registered." });
  }
  return reply(200, { storageId: id });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return reply(204, null, { "Access-Control-Allow-Methods": "GET, HEAD, POST", "Access-Control-Allow-Headers": "Content-Type" });
    }
    const parts = url.pathname.split("/").filter(Boolean);
    if (request.method === "POST" && parts.length === 2 && parts[0] === "upload" && ID.test(parts[1])) {
      return upload(request, env, parts[1], url);
    }
    if (parts.length !== 1 || !ID.test(parts[0])) return reply(404);
    const id = parts[0];
    const sig = url.searchParams.get("sig");
    if (request.method === "DELETE") {
      const exp = Number(url.searchParams.get("exp"));
      if (!(exp > Date.now()) || !(await verified(env.SIGNING_KEY, `delete|${id}|${exp}`, sig))) return reply(403);
      await env.MEDIA.delete(`convex/${id}`);
      return reply(204);
    }
    if (request.method !== "GET" && request.method !== "HEAD") return reply(405);
    if (!(await verified(env.SIGNING_KEY, `get|${id}`, sig))) return reply(404);
    const object = await env.MEDIA.get(`convex/${id}`);
    if (!object) return reply(404);
    const headers = {
      ...base,
      "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "Content-Length": String(object.size),
      "Cache-Control": "public,max-age=31536000,immutable",
    };
    if (object.httpEtag) headers.ETag = object.httpEtag;
    return new Response(request.method === "HEAD" ? null : object.body, { status: 200, headers });
  },
};
