import { createSocket } from "node:dgram";
import { createConnection } from "node:net";
import { createServer } from "node:http";
import { realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";

const BLOCKED_NETWORK_CODES = new Set(["EACCES", "EPERM"]);
const CONTROLLED_EXTERNAL_TEST_IP = "203.0.113.1";

export function isPlaywrightManagedBrowserPath(executablePath, cacheRoot) {
  try {
    const root = realpathSync(cacheRoot);
    const executable = realpathSync(executablePath);
    const pathFromCache = relative(root, executable);
    return (
      pathFromCache !== "" &&
      pathFromCache !== ".." &&
      !pathFromCache.startsWith(`..${sep}`) &&
      !isAbsolute(pathFromCache)
    );
  } catch {
    return false;
  }
}

export function buildSeatbeltProfile(previewPort, debugPort, userDataDirectory) {
  const ports = [previewPort, debugPort];
  if (ports.some((port) => !Number.isInteger(port) || port < 1024 || port > 65535)) {
    throw new Error("route smoke requires valid TCP ports between 1024 and 65535");
  }
  if (previewPort === debugPort) throw new Error("route smoke loopback ports must be distinct");
  const normalizedUserDataDirectory = resolve(userDataDirectory ?? "");
  if (
    dirname(normalizedUserDataDirectory) !== resolve(tmpdir()) ||
    !/^plp-route-smoke-profile-[A-Za-z0-9_-]+$/.test(basename(normalizedUserDataDirectory))
  ) {
    throw new Error("route smoke requires a dedicated route-smoke profile directory");
  }

  const remote = ports.map((port) => `(remote ip "localhost:${port}")`).join(" ");
  const local = ports.map((port) => `(local ip "localhost:${port}")`).join(" ");
  const canonicalTempDirectory = realpathSync(tmpdir());
  const chromeSocketPrefix = `(prefix ${JSON.stringify(join(canonicalTempDirectory, "com.google.Chrome."))})`;
  const chromeProfileSocket = `(literal ${JSON.stringify(join(canonicalTempDirectory, basename(normalizedUserDataDirectory), "SingletonSocket"))})`;
  return [
    "(version 1)",
    "(allow default)",
    `(deny network-outbound (require-not (require-any ${remote} ${chromeProfileSocket})))`,
    `(deny network-bind (require-not (require-any ${local} ${chromeSocketPrefix})))`,
    `(deny network-inbound (require-not (require-any ${local} ${chromeSocketPrefix})))`,
  ].join("\n");
}

export function buildRouteSmokeBuildProfile() {
  return [
    "(version 1)",
    "(allow default)",
    '(deny network-outbound (require-not (remote tcp "localhost:*")))',
    '(deny network-bind (require-not (local ip "localhost:*")))',
    '(deny network-inbound (require-not (local ip "localhost:*")))',
  ].join("\n");
}

export function isApprovedSmokeRequest(rawUrl, previewPort) {
  if (!Number.isInteger(previewPort) || previewPort < 1024 || previewPort > 65535) return false;

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }

  if (url.protocol === "data:" || url.protocol === "blob:") return true;
  if (url.protocol !== "http:" && url.protocol !== "ws:") return false;
  return (
    url.hostname === "127.0.0.1" &&
    url.port === String(previewPort) &&
    !url.username &&
    !url.password
  );
}

export function createLoopbackProbeServer() {
  return createServer((_request, response) => {
    response.writeHead(204, { connection: "close" }).end();
  });
}

export async function verifyLoopbackPort(port) {
  const server = createLoopbackProbeServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  try {
    const response = await fetch(`http://127.0.0.1:${port}/__route_smoke_isolation_probe__`, {
      signal: AbortSignal.timeout(1500),
    });
    if (response.status !== 204) throw new Error(`loopback probe returned HTTP ${response.status}`);
    await response.arrayBuffer();
  } catch (error) {
    throw new Error(`route smoke loopback endpoint ${port} was not available: ${error}`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

function checkExternalTcpBlocked() {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: CONTROLLED_EXTERNAL_TEST_IP, port: 443 });
    let finished = false;
    const timer = setTimeout(() => finish(new Error("external TCP probe timed out")), 1500);
    const finish = (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve();
    };
    socket.once("connect", () => finish(new Error("external TCP probe unexpectedly connected")));
    socket.once("error", (error) => {
      if (BLOCKED_NETWORK_CODES.has(error.code)) finish();
      else finish(new Error(`external TCP probe was not denied by Seatbelt (${error.code})`));
    });
  });
}

function checkExternalUdpBlocked() {
  return new Promise((resolve, reject) => {
    const socket = createSocket("udp4");
    let finished = false;
    const timer = setTimeout(() => finish(new Error("external UDP probe timed out")), 1500);
    const finish = (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve();
    };
    socket.once("error", (error) => {
      if (BLOCKED_NETWORK_CODES.has(error.code)) finish();
      else finish(new Error(`external UDP probe was not denied by Seatbelt (${error.code})`));
    });
    socket.send(
      Buffer.from("route-smoke-isolation-probe"),
      53,
      CONTROLLED_EXTERNAL_TEST_IP,
      (error) => {
        if (error && BLOCKED_NETWORK_CODES.has(error.code)) finish();
        else if (error)
          finish(new Error(`external UDP probe was not denied by Seatbelt (${error.code})`));
        else finish(new Error("external UDP probe was unexpectedly allowed"));
      },
    );
  });
}

export async function verifyRouteSmokeIsolation(previewPort, debugPort) {
  for (const port of [previewPort, debugPort]) await verifyLoopbackPort(port);
  await checkExternalTcpBlocked();
  await checkExternalUdpBlocked();
}

function checkLoopbackUdpBlocked() {
  return new Promise((resolve, reject) => {
    const socket = createSocket("udp4");
    socket.once("error", (error) => {
      socket.close();
      if (BLOCKED_NETWORK_CODES.has(error.code)) resolve();
      else
        reject(
          new Error(`loopback UDP was not denied by the route-smoke build profile (${error.code})`),
        );
    });
    socket.send(Buffer.from("route-smoke-dns-probe"), 53, "127.0.0.1", (error) => {
      if (error) {
        socket.close();
        if (BLOCKED_NETWORK_CODES.has(error.code)) resolve();
        else
          reject(
            new Error(
              `loopback UDP was not denied by the route-smoke build profile (${error.code})`,
            ),
          );
      } else {
        socket.close();
        reject(new Error("route-smoke build unexpectedly allowed loopback UDP"));
      }
    });
  });
}

export async function verifyRouteSmokeBuildIsolation() {
  const server = createLoopbackProbeServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("build loopback probe has no TCP port");
    const response = await fetch(`http://127.0.0.1:${address.port}/__route_smoke_build_probe__`, {
      signal: AbortSignal.timeout(1500),
    });
    if (response.status !== 204) throw new Error(`build loopback returned HTTP ${response.status}`);
    await response.arrayBuffer();
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
  await checkExternalTcpBlocked();
  await checkExternalUdpBlocked();
  await checkLoopbackUdpBlocked();
}
