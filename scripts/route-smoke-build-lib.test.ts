import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  assertNoProductionEndpointsInBuild,
  createOfflineRouteSmokeViteConfig,
  getOfflineRouteSmokeLovableOptions,
} from "./route-smoke-build-lib.mjs";

const projectRoot = "/tmp/plp-route-smoke-project";

describe("offline route-smoke build configuration", () => {
  it("does not activate fixture providers in ordinary builds", () => {
    expect(createOfflineRouteSmokeViteConfig({}, projectRoot)).toBeNull();
    expect(getOfflineRouteSmokeLovableOptions({})).toEqual({});
  });

  it("disables the Lovable wrapper's env-file injection only in offline mode", () => {
    expect(getOfflineRouteSmokeLovableOptions({ PLP_ROUTE_SMOKE_MODE: "offline-fixture" })).toEqual(
      { envDefine: false },
    );
  });

  it("requires the explicit offline mode before selecting fixture providers", () => {
    expect(() =>
      createOfflineRouteSmokeViteConfig({ PLP_ROUTE_SMOKE_MODE: "unknown" }, projectRoot),
    ).toThrow("unsupported route-smoke mode");
  });

  it("leaves backend E2E mode on its separate development config without offline fixtures", () => {
    const env = { PLP_ROUTE_SMOKE_MODE: "backend-e2e" };
    expect(createOfflineRouteSmokeViteConfig(env, projectRoot)).toBeNull();
    expect(getOfflineRouteSmokeLovableOptions(env)).toEqual({});
  });

  it("selects only local fixture adapters and disables env-file loading", () => {
    const config = createOfflineRouteSmokeViteConfig(
      { PLP_ROUTE_SMOKE_MODE: "offline-fixture" },
      projectRoot,
    );

    expect(config?.envDir).toBe(false);
    expect(config?.preview).toEqual({ host: "127.0.0.1" });
    expect(config?.define).toEqual({
      "import.meta.env.VITE_ROUTE_SMOKE_MODE": JSON.stringify("offline-fixture"),
    });
    expect(config?.resolve.alias).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ find: "convex/react" }),
        expect.objectContaining({ find: "convex/react-clerk" }),
        expect.objectContaining({ find: "@clerk/tanstack-react-start" }),
        expect.objectContaining({ find: /^@\/lib\/root-resource-hints$/ }),
      ]),
    );
    expect(JSON.stringify(config)).not.toMatch(/mellow-ermine|clerk\.pakloginpak|convex\.cloud/i);
  });

  it.each([
    ["VITE_CONVEX_URL", "https://mellow-ermine-742.convex.cloud"],
    ["VITE_CLERK_PUBLISHABLE_KEY", "pk_live_not-a-real-key"],
    ["CONVEX_DEPLOYMENT", "prod:mellow-ermine-742"],
    ["CLERK_JWT_ISSUER_DOMAIN", "https://clerk.pakloginpak.web.id"],
    ["HTTPS_PROXY", "http://proxy.example.test"],
  ])("rejects %s from the isolated build", (name, value) => {
    expect(() =>
      createOfflineRouteSmokeViteConfig(
        { PLP_ROUTE_SMOKE_MODE: "offline-fixture", [name]: value },
        projectRoot,
      ),
    ).toThrow(`unsafe environment input: ${name}`);
  });

  it("rejects production service endpoints from the built client bundle", () => {
    const directory = mkdtempSync(join(tmpdir(), "plp-route-smoke-bundle-test-"));
    const clientAssets = join(directory, "client", "assets");
    mkdirSync(clientAssets, { recursive: true });
    writeFileSync(
      join(clientAssets, "app.js"),
      'const convexUrl = "https://mellow-ermine-742.convex.cloud";',
    );

    try {
      expect(() => assertNoProductionEndpointsInBuild(directory)).toThrow(
        "forbidden production endpoint: mellow-ermine-742.convex.cloud",
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("rejects Clerk key material from every built JavaScript target", () => {
    const directory = mkdtempSync(join(tmpdir(), "plp-route-smoke-key-test-"));
    const clientAssets = join(directory, "client", "assets");
    const serverAssets = join(directory, "server", "assets");
    mkdirSync(clientAssets, { recursive: true });
    mkdirSync(serverAssets, { recursive: true });
    const syntheticSecretKey = ["sk", "test", "fixture-only"].join("_");
    writeFileSync(join(serverAssets, "server.js"), `const key = "${syntheticSecretKey}";`);
    writeFileSync(join(clientAssets, "app.js"), "export const app = true;");

    try {
      expect(() => assertNoProductionEndpointsInBuild(directory)).toThrow(
        "Clerk key material in built JavaScript",
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
