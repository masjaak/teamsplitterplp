import { createServer, connect } from "node:net";
import { fetch as undiciFetch, ProxyAgent } from "undici";
import { describe, expect, it } from "vitest";
import {
  buildBackendE2ESeatbeltProfile,
  getBackendE2EConfig,
  getBackendE2EViteOptions,
  getMissingBackendE2EFixtureVariables,
  isAllowedBackendE2EUrl,
  shouldMockBackendE2EImage,
  startBackendE2EConnectProxy,
} from "./backend-e2e-isolation.mjs";

const CLERK_HOST = "renewing-colt-76.clerk.accounts.dev";
const CONVEX_HOST = "formal-peccary-255.convex.cloud";
const CONVEX_SITE_HOST = "formal-peccary-255.convex.site";

function developmentEnvironment() {
  const frontendApi = Buffer.from(`${CLERK_HOST}$`).toString("base64url");
  return {
    CONVEX_DEPLOYMENT: "dev:formal-peccary-255 # team: reza-pahlevi, project: teamsplitterplp",
    VITE_CONVEX_URL: `https://${CONVEX_HOST}`,
    VITE_CONVEX_SITE_URL: `https://${CONVEX_SITE_HOST}`,
    CLERK_JWT_ISSUER_DOMAIN: `https://${CLERK_HOST}`,
    VITE_CLERK_PUBLISHABLE_KEY: `pk_test_${frontendApi}`,
    CLERK_SECRET_KEY: `sk_test_${"a".repeat(32)}`,
  };
}

function listen(server: ReturnType<typeof createServer>) {
  return new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") return reject(new Error("no port"));
      resolve(address.port);
    });
  });
}

function close(server: ReturnType<typeof createServer>) {
  return new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

describe("backend E2E destination guard", () => {
  it("accepts only the exact dedicated dev deployment and Clerk issuer", () => {
    const config = getBackendE2EConfig(developmentEnvironment());

    expect(config.deployment).toBe("dev:formal-peccary-255");
    expect(config.allowedHosts).toEqual([CLERK_HOST, CONVEX_HOST, CONVEX_SITE_HOST]);
  });

  it("builds with only public dev configuration and no Vite env files", () => {
    const options = getBackendE2EViteOptions(developmentEnvironment());

    expect(options.envDefine).toBe(false);
    expect(options.vite.envDir).toBe(false);
    expect(options.vite.define["import.meta.env.VITE_ROUTE_SMOKE_MODE"]).toBe(
      JSON.stringify("backend-e2e"),
    );
    expect(JSON.stringify(options)).not.toContain("sk_test_");
  });

  it.each([
    ["production reference", { CONVEX_DEPLOYMENT: "prod" }],
    ["other dev deployment", { CONVEX_DEPLOYMENT: "dev:another-deployment" }],
    ["production Convex host", { VITE_CONVEX_URL: "https://mellow-ermine-742.convex.cloud" }],
    ["production Clerk key", { VITE_CLERK_PUBLISHABLE_KEY: "pk_live_not-a-dev-key" }],
    ["production issuer", { CLERK_JWT_ISSUER_DOMAIN: "https://accounts.example.com" }],
    ["deploy key", { CONVEX_DEPLOY_KEY: "must-not-be-present" }],
  ])("fails closed for %s", (_name, override) => {
    expect(() => getBackendE2EConfig({ ...developmentEnvironment(), ...override })).toThrow();
  });

  it("allows HTTPS and WSS only for the exact verified dev hosts", () => {
    const config = getBackendE2EConfig(developmentEnvironment());

    expect(isAllowedBackendE2EUrl(`https://${CLERK_HOST}/v1/client`, config)).toBe(true);
    expect(isAllowedBackendE2EUrl(`wss://${CONVEX_HOST}/api/1.0/sync`, config)).toBe(true);
    expect(isAllowedBackendE2EUrl(`https://${CONVEX_SITE_HOST}/action`, config)).toBe(true);
    expect(isAllowedBackendE2EUrl("https://mellow-ermine-742.convex.cloud", config)).toBe(false);
    expect(isAllowedBackendE2EUrl("https://api.clerk.com/v1/testing_tokens", config)).toBe(false);
    expect(isAllowedBackendE2EUrl("https://other.clerk.accounts.dev", config)).toBe(false);
    expect(isAllowedBackendE2EUrl(`http://${CONVEX_HOST}`, config)).toBe(false);
    expect(isAllowedBackendE2EUrl(`https://${CONVEX_HOST}:8443`, config)).toBe(false);
    expect(isAllowedBackendE2EUrl("https://clerk.pakloginpak.web.id", config)).toBe(false);
    expect(isAllowedBackendE2EUrl("https://img.clerk.com/user-avatar.png", config)).toBe(false);
  });

  it("mocks only HTTPS image requests to the exact Clerk image host", () => {
    expect(shouldMockBackendE2EImage("https://img.clerk.com/user-avatar.png", "image")).toBe(true);
    expect(shouldMockBackendE2EImage("https://img.clerk.com/v1/client", "fetch")).toBe(false);
    expect(shouldMockBackendE2EImage("http://img.clerk.com/user-avatar.png", "image")).toBe(false);
    expect(shouldMockBackendE2EImage("https://other.clerk.accounts.dev/avatar.png", "image")).toBe(
      false,
    );
    expect(shouldMockBackendE2EImage("https://img.clerk.com:8443/user-avatar.png", "image")).toBe(
      false,
    );
  });

  it("reports missing test credentials by variable name only", () => {
    expect(getMissingBackendE2EFixtureVariables({})).toContain("CLERK_TESTING_TOKEN");
    const missing = getMissingBackendE2EFixtureVariables({ CLERK_TESTING_TOKEN: "secret" });
    expect(missing).toContain("PLP_E2E_MEMBER_A_EMAIL");
    expect(missing).toContain("PLP_E2E_MEMBER_B_CLERK_USER_ID");
    expect(missing).not.toContain("PLP_E2E_SUPERADMIN_CLERK_USER_ID");
    expect(getMissingBackendE2EFixtureVariables({})).not.toContain("secret");
  });

  it("routes Node HTTPS through the exact proxy and denies an unlisted host", async () => {
    const proxyToken = "b".repeat(64);
    const proxy = await startBackendE2EConnectProxy({
      allowedHosts: new Set([CONVEX_HOST]),
      proxyToken,
    });
    const agent = new ProxyAgent({
      uri: `http://127.0.0.1:${proxy.port}`,
      token: `Basic ${Buffer.from(`plp-e2e:${proxyToken}`).toString("base64")}`,
    });
    try {
      await expect(undiciFetch("https://127.0.0.1/", { dispatcher: agent })).rejects.toThrow();
      expect(proxy.blockedDestinations).toContainEqual({
        host: "127.0.0.1",
        reason: "host_not_allowlisted",
      });
    } finally {
      await agent.close();
      await proxy.close();
    }
  });

  it("challenges unauthenticated browser CONNECT requests with Basic proxy auth", async () => {
    const proxy = await startBackendE2EConnectProxy({
      allowedHosts: new Set([CONVEX_HOST]),
      proxyToken: "c".repeat(64),
    });
    const socket = connect(proxy.port, "127.0.0.1");
    try {
      const response = await new Promise<string>((resolve, reject) => {
        const chunks: Buffer[] = [];
        socket.on("data", (chunk: Buffer) => chunks.push(chunk));
        socket.once("error", reject);
        socket.once("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        socket.write(`CONNECT ${CONVEX_HOST}:443 HTTP/1.1\r\nHost: ${CONVEX_HOST}:443\r\n\r\n`);
      });

      expect(response).toContain("HTTP/1.1 407 Proxy Authentication Required");
      expect(response).toContain('Proxy-Authenticate: Basic realm="plp-backend-e2e"');
      expect(proxy.blockedDestinations).toContainEqual({
        host: CONVEX_HOST,
        reason: "proxy_auth_required",
      });
    } finally {
      socket.destroy();
      await proxy.close();
    }
  });

  it("keeps preview, browser, and proxy egress on the listed loopback ports", () => {
    const profile = buildBackendE2ESeatbeltProfile({
      previewPort: 4173,
      debugPort: 9222,
      proxyPort: 43111,
      userDataDirectory: "/tmp/plp-e2e-profile",
      temporaryDirectory: "/tmp",
    });

    expect(profile).toContain('(remote ip "localhost:4173")');
    expect(profile).toContain('(remote ip "localhost:9222")');
    expect(profile).toContain('(remote ip "localhost:43111")');
    expect(profile).toContain("playwright_chromiumdev_profile-");
    expect(profile).toContain("(deny network-outbound");
    expect(profile).not.toContain("convex.cloud");
    expect(profile).not.toContain("clerk.accounts.dev");
  });

  it("tunnels only an allowlisted CONNECT destination and rejects unknown hosts", async () => {
    const echo = createServer((socket) => socket.on("data", (data) => socket.write(data)));
    const targetPort = await listen(echo);
    const proxy = await startBackendE2EConnectProxy({
      allowedHosts: new Set(["clerk.dev.example"]),
      allowedPorts: new Set([targetPort]),
      proxyToken: "test-only-proxy-token-long-enough",
      resolveHost: () => "127.0.0.1",
    });

    try {
      const client = connect(proxy.port, "127.0.0.1");
      let output = "";
      client.on("data", (chunk) => {
        output += chunk.toString();
      });
      await new Promise<void>((resolve, reject) => {
        client.once("connect", resolve);
        client.once("error", reject);
      });
      client.write(
        `CONNECT clerk.dev.example:${targetPort} HTTP/1.1\r\nHost: clerk.dev.example:${targetPort}\r\nProxy-Authorization: Basic ${Buffer.from("plp-e2e:test-only-proxy-token-long-enough").toString("base64")}\r\n\r\n`,
      );
      await new Promise<void>((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error("proxy tunnel timed out")), 1000);
        const onData = (chunk: Buffer) => {
          output += chunk.toString();
          if (output.includes("200 Connection Established")) {
            clearTimeout(deadline);
            client.off("data", onData);
            resolve();
          }
        };
        client.on("data", onData);
        client.once("error", reject);
      });
      client.write("controlled-loopback-probe");
      await new Promise<void>((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error("loopback echo timed out")), 1000);
        const onData = (chunk: Buffer) => {
          if (chunk.toString().includes("controlled-loopback-probe")) {
            clearTimeout(deadline);
            client.off("data", onData);
            resolve();
          }
        };
        client.on("data", onData);
        client.once("error", reject);
      });
      client.destroy();

      const denied = connect(proxy.port, "127.0.0.1");
      let denial = "";
      denied.on("data", (chunk) => (denial += chunk.toString()));
      await new Promise<void>((resolve, reject) => {
        denied.once("connect", resolve);
        denied.once("error", reject);
      });
      denied.write(
        `CONNECT unknown.example:${targetPort} HTTP/1.1\r\nHost: unknown.example:${targetPort}\r\nProxy-Authorization: Basic ${Buffer.from("plp-e2e:test-only-proxy-token-long-enough").toString("base64")}\r\n\r\n`,
      );
      await new Promise<void>((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error("proxy denial timed out")), 1000);
        denied.on("data", (chunk) => {
          denial += chunk.toString();
          if (denial.includes("403 Forbidden")) {
            clearTimeout(deadline);
            resolve();
          }
        });
      });
      denied.destroy();
      expect(proxy.blockedDestinations).toContainEqual(
        expect.objectContaining({ host: "unknown.example", reason: "host_not_allowlisted" }),
      );

      const production = connect(proxy.port, "127.0.0.1");
      let productionDenial = "";
      production.on("data", (chunk) => (productionDenial += chunk.toString()));
      await new Promise<void>((resolve, reject) => {
        production.once("connect", resolve);
        production.once("error", reject);
      });
      production.write(
        `CONNECT mellow-ermine-742.convex.cloud:${targetPort} HTTP/1.1\r\nHost: mellow-ermine-742.convex.cloud:${targetPort}\r\nProxy-Authorization: Basic ${Buffer.from("plp-e2e:test-only-proxy-token-long-enough").toString("base64")}\r\n\r\n`,
      );
      await new Promise<void>((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error("production denial timed out")), 1000);
        production.on("data", (chunk) => {
          productionDenial += chunk.toString();
          if (productionDenial.includes("403 Forbidden")) {
            clearTimeout(deadline);
            resolve();
          }
        });
      });
      production.destroy();
      expect(proxy.blockedDestinations).toContainEqual(
        expect.objectContaining({
          host: "mellow-ermine-742.convex.cloud",
          reason: "production_host_denied",
        }),
      );
    } finally {
      await proxy.close();
      await close(echo);
    }
  });
});
