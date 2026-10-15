import { expect, test as base } from "@playwright/test";
import {
  getBackendE2EEndpointConfig,
  isAllowedBackendE2EUrl,
  shouldMockBackendE2EImage,
} from "../backend-e2e-isolation.mjs";

const config = getBackendE2EEndpointConfig(process.env);

function isApprovedLocalUrl(rawUrl: string, baseUrl: string) {
  try {
    const candidate = new URL(rawUrl);
    const base = new URL(baseUrl);
    return (
      (candidate.protocol === "http:" || candidate.protocol === "ws:") &&
      candidate.hostname === "127.0.0.1" &&
      candidate.port === base.port &&
      !candidate.username &&
      !candidate.password
    );
  } catch {
    return false;
  }
}

function destinationLabel(rawUrl: string) {
  try {
    const url = new URL(rawUrl);
    return `${url.protocol}//${url.host}`;
  } catch {
    return "unparseable destination";
  }
}

export const test = base.extend({
  page: async ({ page, context, baseURL }, runWithPage) => {
    if (!baseURL) throw new Error("E2E baseURL is required");
    const blocked = new Set<string>();
    const mockedAssets = new Set<string>();
    const approved = (rawUrl: string) =>
      ["data:", "blob:", "about:"].some((scheme) => rawUrl.startsWith(scheme)) ||
      isApprovedLocalUrl(rawUrl, baseURL) ||
      isAllowedBackendE2EUrl(rawUrl, config);

    await context.route("**/*", async (route) => {
      const rawUrl = route.request().url();
      if (shouldMockBackendE2EImage(rawUrl, route.request().resourceType())) {
        mockedAssets.add("img.clerk.com");
        await route.fulfill({
          status: 200,
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
        });
        return;
      }
      if (approved(rawUrl)) {
        await route.continue();
        return;
      }
      blocked.add(destinationLabel(rawUrl));
      await route.abort("blockedbyclient");
    });

    await context.routeWebSocket("**/*", (webSocketRoute) => {
      const rawUrl = webSocketRoute.url();
      if (approved(rawUrl)) {
        webSocketRoute.connectToServer();
        return;
      }
      blocked.add(destinationLabel(rawUrl));
      webSocketRoute.close({ code: 1008, reason: "E2E destination is not allowlisted" });
    });

    try {
      await runWithPage(page);
    } catch (error) {
      const destinations = [...blocked].join(", ");
      const mocked = mockedAssets.size
        ? `\nControlled image fixture used: ${[...mockedAssets].join(", ")}`
        : "";
      if (blocked.size === 0) {
        if (error instanceof Error && mocked) error.message = `${error.message}${mocked}`;
        throw error;
      }
      if (error instanceof Error) {
        error.message = `${error.message}\nUnexpected development E2E destinations were blocked: ${destinations}${mocked}`;
        throw error;
      }
      throw new Error(`Unexpected development E2E destinations were blocked: ${destinations}`);
    }
    if (mockedAssets.size > 0) {
      console.log(`BACKEND_E2E_CONTROLLED_ASSET_MOCKS ${[...mockedAssets].join(", ")}`);
    }
    if (blocked.size > 0) {
      throw new Error(
        `Unexpected development E2E destinations were blocked: ${[...blocked].join(", ")}`,
      );
    }
  },
});

export { expect };
