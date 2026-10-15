export interface BackendE2EConfig {
  deployment: string;
  clerkOrigin: string;
  convexOrigin: string;
  convexSiteOrigin: string;
  allowedHosts: readonly string[];
}

export function getBackendE2EEndpointConfig(
  env: Record<string, string | undefined>,
): BackendE2EConfig;
export function getBackendE2EConfig(env: Record<string, string | undefined>): BackendE2EConfig;
export function getBackendE2EViteOptions(env: Record<string, string | undefined>): {
  envDefine: false;
  vite: {
    envDir: false;
    preview: { host: string };
    define: Record<string, string>;
  };
};
export const BACKEND_E2E_FIXTURE_VARIABLES: readonly string[];
export function getMissingBackendE2EFixtureVariables(
  env: Record<string, string | undefined>,
): string[];
export function isAllowedBackendE2EUrl(rawUrl: string, config: BackendE2EConfig): boolean;
export function shouldMockBackendE2EImage(rawUrl: string, resourceType: string): boolean;
export function buildBackendE2ESeatbeltProfile(input: {
  previewPort: number;
  debugPort: number;
  proxyPort: number;
  userDataDirectory: string;
  temporaryDirectory: string;
}): string;
export function startBackendE2EConnectProxy(input: {
  allowedHosts: Set<string>;
  proxyToken: string;
  allowedPorts?: Set<number>;
  resolveHost?: (host: string) => string;
}): Promise<{
  port: number;
  blockedDestinations: Array<{ host: string; reason: string }>;
  close: () => Promise<void>;
}>;
