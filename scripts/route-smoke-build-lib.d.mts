import type { UserConfig } from "vite";

export function getOfflineRouteSmokeLovableOptions(
  env: Record<string, string | undefined>,
): { envDefine: false } | Record<string, never>;

export function createOfflineRouteSmokeViteConfig(
  env: Record<string, string | undefined>,
  projectRoot: string,
): UserConfig | null;

export function assertNoProductionEndpointsInBuild(outputDirectory: string): void;
