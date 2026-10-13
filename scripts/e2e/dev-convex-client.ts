import { ConvexHttpClient } from "convex/browser";
import { fetch as undiciFetch, ProxyAgent } from "undici";
import { getBackendE2EEndpointConfig, isAllowedBackendE2EUrl } from "../backend-e2e-isolation.mjs";

export function createBackendE2EClient() {
  const config = getBackendE2EEndpointConfig(process.env);
  const proxyToken = process.env.PLP_E2E_PROXY_TOKEN ?? "";
  let proxyUrl: URL;
  try {
    proxyUrl = new URL(process.env.PLP_E2E_PROXY_URL ?? "");
  } catch {
    throw new Error("BLOCKED: backend E2E Node proxy URL is missing or invalid");
  }
  if (
    proxyUrl.protocol !== "http:" ||
    proxyUrl.hostname !== "127.0.0.1" ||
    !proxyUrl.port ||
    proxyUrl.username ||
    proxyUrl.password ||
    proxyUrl.pathname !== "/" ||
    proxyUrl.search ||
    proxyUrl.hash
  ) {
    throw new Error("BLOCKED: backend E2E Node proxy must be an exact loopback origin");
  }
  if (!/^[a-f0-9]{64}$/i.test(proxyToken)) {
    throw new Error("BLOCKED: backend E2E Node proxy token is invalid");
  }

  const dispatcher = new ProxyAgent({
    uri: proxyUrl.origin,
    token: `Basic ${Buffer.from(`plp-e2e:${proxyToken}`).toString("base64")}`,
  });
  const proxyFetch: typeof globalThis.fetch = (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (!isAllowedBackendE2EUrl(url.href, config)) {
      throw new Error(`BLOCKED: Node backend E2E destination is not allowlisted: ${url.origin}`);
    }
    return undiciFetch(input, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(60_000),
      dispatcher,
    } as Parameters<typeof undiciFetch>[1]);
  };

  return {
    client: new ConvexHttpClient(config.convexOrigin, { logger: false, fetch: proxyFetch }),
    close: () => dispatcher.close(),
  };
}
