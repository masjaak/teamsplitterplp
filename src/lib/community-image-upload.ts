import { extractErrorMessage, getDomainErrorCode } from "./errors";

const MAX_COMMUNITY_IMAGE_BYTES = 5 * 1024 * 1024;

type UploadFetcher = (url: string, init: RequestInit) => Promise<Response>;

export function logCommunityImageUploadStep(
  step: string,
  result: "PASS" | "FAIL",
  code: string,
  message?: string,
): void {
  const suffix = message ? ` message=${message}` : "";
  const log = result === "FAIL" ? console.error : console.info;
  log(`[community-image] ${step} ${result} code=${code}${suffix}`);
}

export async function uploadCommunityImage(
  file: File,
  requestUploadUrl: () => Promise<unknown>,
  fetcher: UploadFetcher = (url, init) => fetch(url, init),
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    logCommunityImageUploadStep(
      "validation",
      "FAIL",
      "INVALID_FILE_TYPE",
      "File harus berupa gambar.",
    );
    throw new Error("File harus berupa gambar.");
  }
  if (file.size > MAX_COMMUNITY_IMAGE_BYTES) {
    logCommunityImageUploadStep(
      "validation",
      "FAIL",
      "FILE_TOO_LARGE",
      "Ukuran gambar maksimal 5MB.",
    );
    throw new Error("Ukuran gambar maksimal 5MB.");
  }
  logCommunityImageUploadStep("validation", "PASS", "IMAGE_FILE_VALID");

  let uploadUrl: unknown;
  try {
    uploadUrl = await requestUploadUrl();
  } catch (error) {
    logCommunityImageUploadStep(
      "signed-upload-request",
      "FAIL",
      getDomainErrorCode(error) ?? "SIGNED_UPLOAD_REQUEST_FAILED",
      extractErrorMessage(error, "Izin upload gambar tidak tersedia."),
    );
    throw error;
  }
  if (typeof uploadUrl !== "string" || uploadUrl.length === 0) {
    logCommunityImageUploadStep(
      "signed-upload-request",
      "FAIL",
      "SIGNED_UPLOAD_URL_MISSING",
      "Upload URL gambar tidak tersedia.",
    );
    throw new Error("Upload URL gambar tidak tersedia.");
  }
  logCommunityImageUploadStep("signed-upload-request", "PASS", "SIGNED_UPLOAD_URL_RECEIVED");

  let response: Response;
  try {
    response = await fetcher(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
    });
  } catch (error) {
    logCommunityImageUploadStep(
      "storage-upload",
      "FAIL",
      "STORAGE_UPLOAD_REQUEST_FAILED",
      extractErrorMessage(error, "Upload gambar gagal."),
    );
    throw error;
  }
  if (!response.ok) {
    logCommunityImageUploadStep(
      "storage-upload",
      "FAIL",
      `STORAGE_UPLOAD_HTTP_${response.status}`,
      "Upload gambar gagal.",
    );
    throw new Error("Upload gambar gagal.");
  }
  logCommunityImageUploadStep("storage-upload", "PASS", "STORAGE_UPLOAD_HTTP_2XX");

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    logCommunityImageUploadStep(
      "storage-response",
      "FAIL",
      "STORAGE_RESPONSE_INVALID",
      "Storage ID upload tidak tersedia.",
    );
    throw new Error("Storage ID upload tidak tersedia.");
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    !("storageId" in payload) ||
    typeof payload.storageId !== "string" ||
    payload.storageId.length === 0
  ) {
    logCommunityImageUploadStep(
      "storage-response",
      "FAIL",
      "STORAGE_ID_MISSING",
      "Storage ID upload tidak tersedia.",
    );
    throw new Error("Storage ID upload tidak tersedia.");
  }
  logCommunityImageUploadStep("storage-response", "PASS", "STORAGE_ID_RECEIVED");
  return payload.storageId;
}
