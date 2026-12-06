// Convex ctx.storage on R2 through the plp-media Worker (cloudflare/workers/plp-media).
import { newId, type Store } from "./database.ts";

export type StorageConfig = { mediaUrl: string; signingKey: string };
const UPLOAD_TTL_MS = 60 * 60 * 1000;

export async function sign(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(message)),
  );
  return btoa(String.fromCharCode(...mac))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function createStorage(store: Store, config: StorageConfig, fetcher: typeof fetch = fetch) {
  const signedGet = async (id: string) =>
    `${config.mediaUrl}/${id}?sig=${await sign(config.signingKey, `get|${id}`)}`;
  const storage = {
    async getUrl(id: string) {
      // Unconfigured media renders as "no image" instead of failing the whole query; writes stay strict.
      if (!config.mediaUrl || !config.signingKey) return null;
      return (await store.get("_storage", id)) ? signedGet(id) : null;
    },
    async getMetadata(id: string) {
      const doc = await store.get("_storage", id);
      return doc
        ? {
            storageId: id,
            sha256: doc.sha256,
            size: doc.size,
            contentType: doc.contentType ?? null,
          }
        : null;
    },
    async generateUploadUrl() {
      const id = newId("_storage");
      const exp = Date.now() + UPLOAD_TTL_MS;
      return `${config.mediaUrl}/upload/${id}?exp=${exp}&sig=${await sign(config.signingKey, `upload|${id}|${exp}`)}`;
    },
    async delete(id: string) {
      if (!(await store.get("_storage", id))) throw new Error(`Storage object ${id} not found`);
      const exp = Date.now() + 60_000;
      const sig = await sign(config.signingKey, `delete|${id}|${exp}`);
      // shortcut: object is deleted before the transaction commits; a later rollback leaves metadata pointing at a missing object (renders as a broken image, no data exposure).
      const response = await fetcher(`${config.mediaUrl}/${id}?exp=${exp}&sig=${sig}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error(`Storage delete failed (${response.status})`);
      await store.delete("_storage", id);
    },
    async get(id: string) {
      if (!(await store.get("_storage", id))) return null;
      const response = await fetcher(await signedGet(id));
      return response.ok ? await response.blob() : null;
    },
    async store(blob: Blob) {
      const url = await storage.generateUploadUrl();
      const response = await fetcher(url, {
        method: "POST",
        headers: { "Content-Type": blob.type },
        body: blob,
      });
      if (!response.ok) throw new Error(`Storage upload failed (${response.status})`);
      return ((await response.json()) as { storageId: string }).storageId;
    },
  };
  return storage;
}

/** Called by the Worker after it wrote the object; trusts only the token this runtime signed. */
export async function registerUpload(
  store: Store,
  config: StorageConfig,
  upload: {
    storageId: string;
    exp: number;
    sig: string;
    size: number;
    sha256: string;
    contentType: string;
  },
) {
  const valid =
    upload.exp > Date.now() &&
    typeof upload.sig === "string" &&
    upload.sig === (await sign(config.signingKey, `upload|${upload.storageId}|${upload.exp}`));
  if (!valid) throw new Error("Invalid upload token");
  if (!Number.isInteger(upload.size) || upload.size < 0 || typeof upload.sha256 !== "string")
    throw new Error("Invalid upload metadata");
  if (await store.get("_storage", upload.storageId)) return;
  await store.insert("_storage", {
    _id: upload.storageId,
    _creationTime: Date.now(),
    size: upload.size,
    sha256: upload.sha256,
    contentType: upload.contentType,
  });
}
