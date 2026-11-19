import { describe, expect, it, vi } from "vitest";
import { createMediaHandler, presignR2GetUrl } from "../../supabase/functions/plp-media/handler";

const env = {
  SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-fixture-key",
  CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
  R2_ACCESS_KEY_ID: "b".repeat(32),
  R2_SECRET_ACCESS_KEY: "c".repeat(64),
  R2_EXPECTED_BUCKET: "plp-media-dev",
};

const metadata = {
  r2_bucket: "plp-media-dev",
  r2_object_key: "convex/kgfixture-private-source-id",
  mime_type: "image/webp",
  byte_count: 4,
};
const publicId = "11111111-1111-4111-8111-111111111111";

const request = (params: Record<string, string>) => {
  const url = new URL("https://media.test/functions/v1/plp-media");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return new Request(url, { method: "GET" });
};

describe("private R2 public-landing media proxy", () => {
  it("streams only the DB-authorized public asset without exposing source or alias IDs", async () => {
    const rpc = vi.fn(async () => metadata);
    const r2 = vi.fn(async () => new Response("food", {
      status: 200,
      headers: { "Content-Length": "4", "Content-Type": "image/webp" },
    }));
    const handler = createMediaHandler({
      env,
      rpc,
      fetcher: r2 as unknown as typeof fetch,
      now: () => new Date("2026-11-19T05:00:00.000Z"),
    });

    const response = await handler(request({ publicId }));
    expect(response.status).toBe(200);
    const payload = await response.text();
    expect(payload).toBe("food");
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Location")).toBeNull();
    expect(payload).not.toContain("kgfixture-private-source-id");
    expect(payload).not.toContain(publicId);
    expect(rpc).toHaveBeenCalledWith("plp_media_public_lookup_v1", {
      p_public_media_id: publicId,
      p_bucket: "plp-media-dev",
    });
    expect(String(r2.mock.calls[0][0])).toContain("plp-media-dev.");
    expect(String(r2.mock.calls[0][0])).toContain(".r2.cloudflarestorage.com/convex/");
    expect(String(r2.mock.calls[0][0])).not.toContain("server-only-fixture-key");
  });

  it("does not contact R2 for an inactive or non-public alias", async () => {
    const rpc = vi.fn(async () => null);
    const r2 = vi.fn();
    const response = await createMediaHandler({ env, rpc, fetcher: r2 as unknown as typeof fetch })(
      request({ publicId: "22222222-2222-4222-8222-222222222222" }),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Media not found" });
    expect(r2).not.toHaveBeenCalled();
  });

  it("rejects corrupt registry metadata and keeps the DEV endpoint pinned", async () => {
    for (const invalid of [
      { ...metadata, r2_object_key: "../private" },
      { ...metadata, r2_bucket: "plp-media-prod" },
      { ...metadata, mime_type: "text/html" },
    ]) {
      const r2 = vi.fn();
      const response = await createMediaHandler({
        env,
        rpc: async () => invalid,
        fetcher: r2 as unknown as typeof fetch,
      })(request({ publicId }));
      expect(response.status).toBe(404);
      expect(r2).not.toHaveBeenCalled();
    }

    const rpc = vi.fn();
    const response = await createMediaHandler({
      env: { ...env, SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" },
      rpc,
      fetcher: vi.fn() as unknown as typeof fetch,
    })(request({ publicId }));
    expect(response.status).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed when the R2 object size differs from the verified ledger", async () => {
    const r2 = vi.fn(async () => new Response("tiny", {
      status: 200,
      headers: { "Content-Length": "4" },
    }));
    const response = await createMediaHandler({
      env,
      rpc: async () => ({ ...metadata, byte_count: 5 }),
      fetcher: r2 as unknown as typeof fetch,
    })(request({ publicId }));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Media unavailable" });
  });

  it("rejects caller-supplied buckets, object keys, and Convex storage IDs before database access", async () => {
    const rpc = vi.fn();
    const handler = createMediaHandler({ env, rpc, fetcher: vi.fn() as unknown as typeof fetch });
    for (const body of [
      { publicId, bucket: "plp-media-prod" },
      { publicId, objectKey: "convex/other" },
      { publicId: "../private" },
      { storageId: "kgfixturepublicimage" },
      {},
    ]) {
      expect((await handler(request(body))).status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed when private R2 credentials are missing", async () => {
    const rpc = vi.fn();
    const response = await createMediaHandler({
      env: { ...env, R2_SECRET_ACCESS_KEY: undefined },
      rpc,
      fetcher: vi.fn() as unknown as typeof fetch,
    })(request({ publicId }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Media service unavailable" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed aliases and handles CORS preflight without a lookup", async () => {
    const rpc = vi.fn();
    const handler = createMediaHandler({ env, rpc, fetcher: vi.fn() as unknown as typeof fetch });
    const invalid = await handler(request({ publicId: "x".repeat(3000) }));
    expect(invalid.status).toBe(400);
    const preflight = await handler(new Request("https://media.test", { method: "OPTIONS" }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("creates a short-lived SigV4 URL without returning it to the caller", async () => {
    const url = await presignR2GetUrl({
      accountId: env.CLOUDFLARE_ACCOUNT_ID,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      bucket: env.R2_EXPECTED_BUCKET,
      objectKey: metadata.r2_object_key,
      now: new Date("2026-11-19T05:00:00.000Z"),
    });
    const parsed = new URL(url);
    expect(parsed.hostname).toBe(`plp-media-dev.${env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`);
    expect(parsed.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(parsed.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(parsed.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
    expect(parsed.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    expect(url).not.toContain(env.R2_SECRET_ACCESS_KEY);
  });
});
