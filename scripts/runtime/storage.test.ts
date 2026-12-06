import { describe, expect, it, vi } from "vitest";
import { createDatabase, MemoryStore } from "../../supabase/runtime/database";
import { createStorage, registerUpload, sign } from "../../supabase/runtime/storage";
import { sign as workerSign } from "../../cloudflare/workers/plp-media/worker.mjs";

const config = { mediaUrl: "https://media.test", signingKey: "k" };
const ID = "kg201qvpgkjay8z44h0h3ttk518abs7s";

describe("runtime storage", () => {
  it("reads uploaded metadata through both Convex system.get signatures", async () => {
    const store = new MemoryStore();
    store.load("_storage", { _id: ID, _creationTime: 1, size: 123, contentType: "image/png" });
    const db = createDatabase(store, {});
    expect(await db.system.get("_storage", ID)).toMatchObject({ size: 123, contentType: "image/png" });
    expect(await db.system.get(ID)).toMatchObject({ size: 123 });
    expect(await db.system.get("_storage", "missing")).toBeNull();
  });
  it("signs exactly like the media worker", async () => {
    expect(await sign("k", "get|x")).toBe(await workerSign("k", "get|x"));
  });

  it("returns a capability URL only for registered files", async () => {
    const store = new MemoryStore();
    const storage = createStorage(store, config);
    expect(await storage.getUrl(ID)).toBeNull();
    store.load("_storage", {
      _id: ID,
      _creationTime: 1,
      size: 3,
      sha256: "x",
      contentType: "image/png",
    });
    expect(await storage.getUrl(ID)).toBe(
      `https://media.test/${ID}?sig=${await sign("k", `get|${ID}`)}`,
    );
  });

  it("returns no image URL instead of failing reads when media is not configured", async () => {
    const store = new MemoryStore();
    store.load("_storage", { _id: ID, _creationTime: 1, size: 3, sha256: "x", contentType: "image/png" });
    for (const missing of [{ mediaUrl: "", signingKey: "" }, { mediaUrl: "https://media.test", signingKey: "" }]) {
      const storage = createStorage(store, missing);
      expect(await storage.getUrl(ID)).toBeNull();
      await expect(storage.generateUploadUrl()).rejects.toThrow();
      await expect(
        registerUpload(store, missing, { storageId: ID, exp: Date.now() + 60_000, sig: "", size: 1, sha256: "x", contentType: "image/png" }),
      ).rejects.toThrow();
    }
  });

  it("issues expiring upload URLs and registers only correctly signed uploads", async () => {
    const store = new MemoryStore();
    const url = new URL(await createStorage(store, config).generateUploadUrl());
    const id = url.pathname.split("/")[2];
    const exp = Number(url.searchParams.get("exp"));
    expect(exp).toBeGreaterThan(Date.now());
    const sig = url.searchParams.get("sig")!;
    await expect(
      registerUpload(store, config, {
        storageId: id,
        exp,
        sig: "forged",
        size: 1,
        sha256: "s",
        contentType: "image/png",
      }),
    ).rejects.toThrow();
    await registerUpload(store, config, {
      storageId: id,
      exp,
      sig,
      size: 1,
      sha256: "s",
      contentType: "image/png",
    });
    expect(await store.get("_storage", id)).toMatchObject({ size: 1, contentType: "image/png" });
    expect(await createDatabase(store, {}).system.get("_storage", id)).toMatchObject({
      size: 1,
      contentType: "image/png",
    });
    await expect(
      registerUpload(store, config, {
        storageId: ID,
        exp: Date.now() - 1,
        sig: await sign("k", `upload|${ID}|${Date.now() - 1}`),
        size: 1,
        sha256: "s",
        contentType: "image/png",
      }),
    ).rejects.toThrow();
  });

  it("deletes the object through a signed request before removing metadata", async () => {
    const store = new MemoryStore();
    store.load("_storage", {
      _id: ID,
      _creationTime: 1,
      size: 3,
      sha256: "x",
      contentType: "image/png",
    });
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
    await createStorage(store, config, fetcher).delete(ID);
    const called = new URL(fetcher.mock.calls[0][0] as string);
    expect(called.pathname).toBe(`/${ID}`);
    expect((fetcher.mock.calls[0][1] as RequestInit).method).toBe("DELETE");
    expect(await store.get("_storage", ID)).toBeNull();
    const failing = vi.fn(async () => new Response(null, { status: 500 }));
    store.load("_storage", {
      _id: ID,
      _creationTime: 1,
      size: 3,
      sha256: "x",
      contentType: "image/png",
    });
    await expect(createStorage(store, config, failing).delete(ID)).rejects.toThrow();
    expect(await store.get("_storage", ID)).not.toBeNull();
  });
});
