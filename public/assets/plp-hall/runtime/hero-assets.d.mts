export function createHeroAssets(signal?: AbortSignal): {
  variant: "mobile" | "desktop";
  modelFiles: string[];
  modelRequests: Promise<Response>[];
  startedAt: number;
};
