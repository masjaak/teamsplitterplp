import { extractErrorMessage, getDomainErrorCode } from "./errors";

const MAX_COMMUNITY_IMAGE_BYTES = 5 * 1024 * 1024;

type UploadFetcher = (url: string, init: RequestInit) => Promise<Response>;

export type CommunityImageUploadProgressStage =
  | "UPLOAD_URL_REQUESTED"
  | "UPLOAD_URL_RECEIVED"
  | "UPLOAD_URL_FAILED"
  | "STORAGE_UPLOAD_STARTED"
  | "STORAGE_UPLOAD_SUCCESS"
  | "STORAGE_UPLOAD_FAILED"
  | "STORAGE_ID_RECEIVED";
type UploadProgress = (stage: CommunityImageUploadProgressStage, error?: unknown) => void;

export function logCommunityImageUploadStep(
  step: string,
  result: "PASS" | "FAIL",
  code: string,
  message?: string,
): void {
  const safeMessage = message
    ?.replace(/https?:\/\/\S+/gi, "[URL redacted]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/(adminToken|token|secret|key)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[token redacted]");
  const suffix = safeMessage ? ` message=${safeMessage}` : "";
  const log = result === "FAIL" ? console.error : console.info;
  log(`[community-image] ${step} ${result} code=${code}${suffix}`);
}

export async function uploadCommunityImage(
  file: File,
  requestUploadUrl: () => Promise<unknown>,
  fetcher: UploadFetcher = (url, init) => fetch(url, init),
  onProgress?: UploadProgress,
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
  onProgress?.("UPLOAD_URL_REQUESTED");
  try {
    uploadUrl = await requestUploadUrl();
  } catch (error) {
    onProgress?.("UPLOAD_URL_FAILED", error);
    logCommunityImageUploadStep(
      "signed-upload-request",
      "FAIL",
      getDomainErrorCode(error) ?? "SIGNED_UPLOAD_REQUEST_FAILED",
      extractErrorMessage(error, "Izin upload gambar tidak tersedia."),
    );
    throw error;
  }
  if (typeof uploadUrl !== "string" || uploadUrl.length === 0) {
    onProgress?.("UPLOAD_URL_FAILED");
    logCommunityImageUploadStep(
      "signed-upload-request",
      "FAIL",
      "SIGNED_UPLOAD_URL_MISSING",
      "Upload URL gambar tidak tersedia.",
    );
    throw new Error("Upload URL gambar tidak tersedia.");
  }
  onProgress?.("UPLOAD_URL_RECEIVED");
  logCommunityImageUploadStep("signed-upload-request", "PASS", "SIGNED_UPLOAD_URL_RECEIVED");

  let response: Response;
  onProgress?.("STORAGE_UPLOAD_STARTED");
  try {
    response = await fetcher(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
    });
  } catch (error) {
    onProgress?.("STORAGE_UPLOAD_FAILED", error);
    logCommunityImageUploadStep(
      "storage-upload",
      "FAIL",
      "STORAGE_UPLOAD_REQUEST_FAILED",
      extractErrorMessage(error, "Upload gambar gagal."),
    );
    throw error;
  }
  if (!response.ok) {
    onProgress?.("STORAGE_UPLOAD_FAILED");
    logCommunityImageUploadStep(
      "storage-upload",
      "FAIL",
      `STORAGE_UPLOAD_HTTP_${response.status}`,
      "Upload gambar gagal.",
    );
    throw new Error("Upload gambar gagal.");
  }
  onProgress?.("STORAGE_UPLOAD_SUCCESS");
  logCommunityImageUploadStep("storage-upload", "PASS", "STORAGE_UPLOAD_HTTP_2XX");

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    onProgress?.("STORAGE_UPLOAD_FAILED");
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
    onProgress?.("STORAGE_UPLOAD_FAILED");
    logCommunityImageUploadStep(
      "storage-response",
      "FAIL",
      "STORAGE_ID_MISSING",
      "Storage ID upload tidak tersedia.",
    );
    throw new Error("Storage ID upload tidak tersedia.");
  }
  onProgress?.("STORAGE_ID_RECEIVED");
  logCommunityImageUploadStep("storage-response", "PASS", "STORAGE_ID_RECEIVED");
  return payload.storageId;
}
