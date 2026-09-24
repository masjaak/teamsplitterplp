import { describe, expect, it, vi } from "vitest";
import { uploadCommunityImage } from "./community-image-upload";

function imageFile(size = 3) {
  return new File([new Uint8Array(size)], "season.png", { type: "image/png" });
}

describe("community image upload contract", () => {
  it("validates the file and sends it to the canonical Convex storage URL", async () => {
    const file = imageFile();
    const requestUploadUrl = vi.fn(async () => "https://convex.test/upload");
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      expect(init?.headers).toEqual({ "Content-Type": "image/png" });
      expect(init?.body).toBe(file);
      return new Response(JSON.stringify({ storageId: "storage-a" }), { status: 200 });
    });

    await expect(uploadCommunityImage(file, requestUploadUrl, fetcher)).resolves.toBe("storage-a");
    expect(requestUploadUrl).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reports the authenticated banner upload boundary sequence", async () => {
    const stages: string[] = [];

    await uploadCommunityImage(
      imageFile(),
      async () => "https://convex.test/upload",
      async () => new Response(JSON.stringify({ storageId: "storage-a" }), { status: 200 }),
      (stage) => stages.push(stage),
    );

    expect(stages).toEqual([
      "UPLOAD_URL_REQUESTED",
      "UPLOAD_URL_RECEIVED",
      "STORAGE_UPLOAD_STARTED",
      "STORAGE_UPLOAD_SUCCESS",
      "STORAGE_ID_RECEIVED",
    ]);
  });

  it("reports the first failed upload boundary", async () => {
    const stages: string[] = [];

    await expect(
      uploadCommunityImage(
        imageFile(),
        async () => {
          throw new Error("permission denied");
        },
        undefined,
        (stage) => stages.push(stage),
      ),
    ).rejects.toThrow("permission denied");

    expect(stages).toEqual(["UPLOAD_URL_REQUESTED", "UPLOAD_URL_FAILED"]);
  });

  it("stops at the storage boundary when the POST fails", async () => {
    const stages: string[] = [];

    await expect(
      uploadCommunityImage(
        imageFile(),
        async () => "https://convex.test/upload",
        async () => new Response("failed", { status: 503 }),
        (stage) => stages.push(stage),
      ),
    ).rejects.toThrow("Upload gambar gagal.");

    expect(stages).toEqual([
      "UPLOAD_URL_REQUESTED",
      "UPLOAD_URL_RECEIVED",
      "STORAGE_UPLOAD_STARTED",
      "STORAGE_UPLOAD_FAILED",
    ]);
  });

  it.each([
    [new File(["not-image"], "notes.txt", { type: "text/plain" }), "File harus berupa gambar."],
    [imageFile(5 * 1024 * 1024 + 1), "Ukuran gambar maksimal 5MB."],
  ])("rejects invalid input before creating a storage upload: %s", async (file, message) => {
    const requestUploadUrl = vi.fn();
    const fetcher = vi.fn();

    await expect(uploadCommunityImage(file, requestUploadUrl, fetcher)).rejects.toThrow(message);
    expect(requestUploadUrl).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    [new Response("failed", { status: 500 }), "Upload gambar gagal."],
    [new Response(JSON.stringify({}), { status: 200 }), "Storage ID upload tidak tersedia."],
  ])("rejects an incomplete storage response", async (response, message) => {
    await expect(
      uploadCommunityImage(
        imageFile(),
        async () => "https://convex.test/upload",
        async () => response,
      ),
    ).rejects.toThrow(message);
  });
});
