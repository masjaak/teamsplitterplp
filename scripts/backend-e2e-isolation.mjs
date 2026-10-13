import { timingSafeEqual } from "node:crypto";
import { realpathSync } from "node:fs";
import { createServer } from "node:http";
import { connect as createConnection } from "node:net";
import { basename, join } from "node:path";

const EXPECTED_DEPLOYMENT = "dev:formal-peccary-255";
const EXPECTED_CLERK_HOST = "renewing-colt-76.clerk.accounts.dev";
const EXPECTED_CONVEX_HOST = "formal-peccary-255.convex.cloud";
const EXPECTED_CONVEX_SITE_HOST = "formal-peccary-255.convex.site";
const PRODUCTION_HOSTS = new Set([
  "mellow-ermine-742.convex.cloud",
  "mellow-ermine-742.convex.site",
  "api.clerk.com",
  "clerk.pakloginpak.web.id",
  "teamsplitterplp.vercel.app",
]);

function clean(value) {
  return typeof value === "string" ? value.trim().replace(/\s+#.*$/, "") : "";
}

function exactHttpsOrigin(value, expectedHost, name) {
  let url;
  try {
    url = new URL(clean(value));
  } catch {
    throw new Error(`${name} must be a valid HTTPS origin`);
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== expectedHost ||
    url.port ||
    url.pathname !== "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(`${name} does not match the verified development origin`);
  }
  return url.origin;
}

function decodeClerkPublishableHost(value) {
  const match = clean(value).match(/^pk_(test|live)_([A-Za-z0-9_-]+)$/);
  if (!match || match[1] !== "test") throw new Error("Clerk publishable key must be test mode");
  let host;
  try {
    host = Buffer.from(match[2], "base64url").toString("utf8").replace(/\$$/, "");
  } catch {
    throw new Error("Clerk publishable key has an invalid encoded frontend host");
  }
  if (host !== EXPECTED_CLERK_HOST) {
    throw new Error("Clerk publishable key does not match the verified development issuer");
  }
  return host;
}

export function getBackendE2EEndpointConfig(env) {
  if (clean(env.CONVEX_DEPLOYMENT) !== EXPECTED_DEPLOYMENT) {
    throw new Error("Convex deployment must be the verified dev/tournament-v2 deployment");
  }
  if (env.CONVEX_DEPLOY_KEY) throw new Error("CONVEX_DEPLOY_KEY must not be active in E2E");
  const convexOrigin = exactHttpsOrigin(
    env.VITE_CONVEX_URL,
    EXPECTED_CONVEX_HOST,
    "VITE_CONVEX_URL",
  );
  const convexSiteOrigin = exactHttpsOrigin(
    env.VITE_CONVEX_SITE_URL,
    EXPECTED_CONVEX_SITE_HOST,
    "VITE_CONVEX_SITE_URL",
  );
  const clerkOrigin = exactHttpsOrigin(
    env.CLERK_JWT_ISSUER_DOMAIN,
    EXPECTED_CLERK_HOST,
    "CLERK_JWT_ISSUER_DOMAIN",
  );
  const clerkHost = decodeClerkPublishableHost(env.VITE_CLERK_PUBLISHABLE_KEY);
  if (new URL(clerkOrigin).hostname !== clerkHost) {
    throw new Error("Clerk issuer and publishable key must identify the same dev instance");
  }
  return Object.freeze({
    deployment: EXPECTED_DEPLOYMENT,
    clerkOrigin,
    convexOrigin,
    convexSiteOrigin,
    allowedHosts: Object.freeze([clerkHost, EXPECTED_CONVEX_HOST, EXPECTED_CONVEX_SITE_HOST]),
  });
}

export function getBackendE2EConfig(env) {
  const config = getBackendE2EEndpointConfig(env);
  if (!/^sk_test_[A-Za-z0-9_-]{20,}$/.test(clean(env.CLERK_SECRET_KEY))) {
    throw new Error("Clerk Secret Key must be the verified development test key");
  }
  return config;
}

export function getBackendE2EViteOptions(env) {
  const config = getBackendE2EEndpointConfig(env);
  return {
    envDefine: false,
    vite: {
      envDir: false,
      preview: { host: "127.0.0.1" },
      define: {
        "import.meta.env.VITE_CONVEX_URL": JSON.stringify(config.convexOrigin),
        "import.meta.env.VITE_CONVEX_SITE_URL": JSON.stringify(config.convexSiteOrigin),
        "import.meta.env.VITE_CLERK_PUBLISHABLE_KEY": JSON.stringify(
          clean(env.VITE_CLERK_PUBLISHABLE_KEY),
        ),
        "import.meta.env.VITE_ROUTE_SMOKE_MODE": JSON.stringify("backend-e2e"),
      },
    },
  };
}

export const BACKEND_E2E_FIXTURE_VARIABLES = Object.freeze([
  "CLERK_TESTING_TOKEN",
  "PLP_E2E_MEMBER_A_EMAIL",
  "PLP_E2E_MEMBER_A_CLERK_USER_ID",
  "PLP_E2E_MEMBER_B_EMAIL",
  "PLP_E2E_MEMBER_B_CLERK_USER_ID",
  "PLP_E2E_SUPERADMIN_USERNAME",
  "PLP_E2E_SUPERADMIN_PASSWORD",
  "PLP_E2E_BRACKET_OPERATOR_USERNAME",
  "PLP_E2E_BRACKET_OPERATOR_PASSWORD",
]);

export function getMissingBackendE2EFixtureVariables(env) {
  return BACKEND_E2E_FIXTURE_VARIABLES.filter((name) => !clean(env[name]));
}

export function isAllowedBackendE2EUrl(rawUrl, config) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  return (
    (url.protocol === "https:" || url.protocol === "wss:") &&
    !url.username &&
    !url.password &&
    (!url.port || url.port === "443") &&
    config.allowedHosts.includes(url.hostname.toLowerCase()) &&
    !PRODUCTION_HOSTS.has(url.hostname.toLowerCase())
  );
}

export function shouldMockBackendE2EImage(rawUrl, resourceType) {
  if (resourceType !== "image") return false;
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.hostname.toLowerCase() === "img.clerk.com" &&
    (!url.port || url.port === "443") &&
    !url.username &&
    !url.password
  );
}

function validateLocalPort(port, label) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`${label} must be a valid unprivileged TCP port`);
  }
}

export function buildBackendE2ESeatbeltProfile({
  previewPort,
  debugPort,
  proxyPort,
  userDataDirectory,
  temporaryDirectory,
}) {
  const ports = [previewPort, debugPort, proxyPort];
  ports.forEach((port, index) =>
    validateLocalPort(port, ["previewPort", "debugPort", "proxyPort"][index]),
  );
  if (new Set(ports).size !== ports.length) throw new Error("E2E loopback ports must be distinct");
  if (!userDataDirectory || !temporaryDirectory) throw new Error("E2E browser paths are required");

  const remote = ports.map((port) => `(remote ip "localhost:${port}")`).join(" ");
  const local = [previewPort, debugPort].map((port) => `(local ip "localhost:${port}")`).join(" ");
  const tempRoot = realpathSync(temporaryDirectory);
  const chromeSocketPrefix = `(prefix ${JSON.stringify(join(tempRoot, "com.google.Chrome."))})`;
  const playwrightProfilePrefix = `(prefix ${JSON.stringify(join(tempRoot, "playwright_chromiumdev_profile-"))})`;
  const chromeProfileSocket = `(literal ${JSON.stringify(join(tempRoot, basename(userDataDirectory), "SingletonSocket"))})`;

  return [
    "(version 1)",
    "(allow default)",
    `(deny network-outbound (require-not (require-any ${remote} ${chromeProfileSocket} ${playwrightProfilePrefix})))`,
    `(deny network-bind (require-not (require-any ${local} ${chromeSocketPrefix} ${playwrightProfilePrefix})))`,
    `(deny network-inbound (require-not (require-any ${local} ${chromeSocketPrefix} ${playwrightProfilePrefix})))`,
  ].join("\n");
}

function expectedProxyAuthorization(token) {
  return `Basic ${Buffer.from(`plp-e2e:${token}`).toString("base64")}`;
}

function equalHeader(actual, expected) {
  if (typeof actual !== "string") return false;
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

function parseConnectAuthority(authority) {
  if (typeof authority !== "string" || authority.length > 255) return null;
  let url;
  try {
    url = new URL(`https://${authority}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (
    !/^[a-z0-9.-]+$/.test(host) ||
    host.startsWith(".") ||
    host.endsWith(".") ||
    host.includes("..") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    return null;
  }
  return { host, port: Number(url.port || 443) };
}

function blockedReason(host, allowedHosts, port, allowedPorts) {
  if (PRODUCTION_HOSTS.has(host) || host.endsWith(".clerk.accounts.com")) {
    return "production_host_denied";
  }
  if (!allowedHosts.has(host)) return "host_not_allowlisted";
  if (!allowedPorts.has(port)) return "port_not_allowlisted";
  return null;
}

export async function startBackendE2EConnectProxy({
  allowedHosts,
  proxyToken,
  allowedPorts = new Set([443]),
  resolveHost = (host) => host,
}) {
  if (!(allowedHosts instanceof Set) || allowedHosts.size === 0) {
    throw new Error("E2E proxy requires an exact non-empty host allowlist");
  }
  if ([...allowedHosts].some((host) => host.includes("*") || host !== host.toLowerCase())) {
    throw new Error("E2E proxy allowlist must contain exact lowercase hostnames");
  }
  if (typeof proxyToken !== "string" || proxyToken.length < 32) {
    throw new Error("E2E proxy requires a high-entropy local authorization token");
  }
  const blockedDestinations = [];
  const server = createServer((_request, response) => {
    response.writeHead(405, { connection: "close" }).end();
  });

  server.on("connect", (request, client, head) => {
    const target = parseConnectAuthority(request.url);
    const auth = request.headers["proxy-authorization"];
    if (!equalHeader(auth, expectedProxyAuthorization(proxyToken))) {
      blockedDestinations.push({
        host: target?.host ?? "invalid_target",
        reason: "proxy_auth_required",
      });
      client.end(
        'HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="plp-backend-e2e"\r\nConnection: close\r\n\r\n',
      );
      return;
    }
    if (!target) {
      blockedDestinations.push({ host: "invalid_target", reason: "invalid_target" });
      client.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    const reason = blockedReason(target.host, allowedHosts, target.port, allowedPorts);
    if (reason) {
      blockedDestinations.push({ host: target.host, reason });
      client.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }

    let address;
    try {
      address = resolveHost(target.host);
    } catch {
      blockedDestinations.push({ host: target.host, reason: "destination_resolution_failed" });
      client.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
      return;
    }
    const upstream = createConnection({ host: address, port: target.port });
    upstream.once("connect", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) upstream.write(head);
      client.pipe(upstream);
      upstream.pipe(client);
    });
    upstream.once("error", () => {
      blockedDestinations.push({ host: target.host, reason: "upstream_connection_failed" });
      client.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
    });
    client.once("error", () => upstream.destroy());
    client.once("close", () => upstream.destroy());
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("E2E proxy failed to bind loopback");
  return {
    port: address.port,
    blockedDestinations,
    close: () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}
