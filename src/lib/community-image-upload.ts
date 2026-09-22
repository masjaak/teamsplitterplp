const MAX_COMMUNITY_IMAGE_BYTES = 5 * 1024 * 1024;

type UploadFetcher = (url: string, init: RequestInit) => Promise<Response>;

export async function uploadCommunityImage(
  file: File,
  requestUploadUrl: () => Promise<unknown>,
  fetcher: UploadFetcher = (url, init) => fetch(url, init),
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("File harus berupa gambar.");
  }
  if (file.size > MAX_COMMUNITY_IMAGE_BYTES) {
    throw new Error("Ukuran gambar maksimal 5MB.");
  }

  const uploadUrl = await requestUploadUrl();
  if (typeof uploadUrl !== "string" || uploadUrl.length === 0) {
    throw new Error("Upload URL gambar tidak tersedia.");
  }

  const response = await fetcher(uploadUrl, {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  if (!response.ok) throw new Error("Upload gambar gagal.");

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Storage ID upload tidak tersedia.");
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    !("storageId" in payload) ||
    typeof payload.storageId !== "string" ||
    payload.storageId.length === 0
  ) {
    throw new Error("Storage ID upload tidak tersedia.");
  }
  return payload.storageId;
}
