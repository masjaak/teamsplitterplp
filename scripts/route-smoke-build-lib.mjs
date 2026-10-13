import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const ROUTE_SMOKE_MODE = "offline-fixture";
const UNSAFE_BUILD_ENV =
  /^(?:VITE_|CONVEX_|CLERK_|VERCEL_|HTTP_PROXY$|HTTPS_PROXY$|ALL_PROXY$|NO_PROXY$|NODE_OPTIONS$|NODE_PATH$|NODE_EXTRA_CA_CERTS$)/i;

export function getOfflineRouteSmokeLovableOptions(env) {
  return env.PLP_ROUTE_SMOKE_MODE === ROUTE_SMOKE_MODE ? { envDefine: false } : {};
}

export function createOfflineRouteSmokeViteConfig(env, projectRoot) {
  const requestedMode = env.PLP_ROUTE_SMOKE_MODE;
  if (!requestedMode) return null;
  if (requestedMode === "backend-e2e") return null;
  if (requestedMode !== ROUTE_SMOKE_MODE) {
    throw new Error(`unsupported route-smoke mode: ${requestedMode}`);
  }

  const unsafeName = Object.keys(env).find(
    (name) => UNSAFE_BUILD_ENV.test(name) && Boolean(env[name]),
  );
  if (unsafeName) throw new Error(`unsafe environment input: ${unsafeName}`);

  const qaRoot = resolve(projectRoot, "qa", "tournament-v2");
  return {
    envDir: false,
    define: {
      "import.meta.env.VITE_ROUTE_SMOKE_MODE": JSON.stringify(ROUTE_SMOKE_MODE),
    },
    preview: { host: "127.0.0.1" },
    resolve: {
      alias: [
        {
          find: /^@\/lib\/convex$/,
          replacement: resolve(qaRoot, "fixture-client.ts"),
        },
        {
          find: /^@\/lib\/root-resource-hints$/,
          replacement: resolve(qaRoot, "fixture-root-resource-hints.ts"),
        },
        {
          find: "convex/react-clerk",
          replacement: resolve(qaRoot, "fixture-react-provider.tsx"),
        },
        {
          find: "convex/react",
          replacement: resolve(qaRoot, "fixture-react.ts"),
        },
        {
          find: "@clerk/tanstack-react-start",
          replacement: resolve(qaRoot, "fixture-clerk.tsx"),
        },
      ],
    },
  };
}

export function assertNoProductionEndpointsInBuild(outputDirectory) {
  const buildRoot = resolve(outputDirectory);
  const clientDirectory = resolve(buildRoot, "client");
  if (!existsSync(clientDirectory)) throw new Error("offline build has no client output");
  const files = [];
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && /\.(?:m?js)$/i.test(entry.name)) files.push(path);
    }
  };
  visit(buildRoot);
  if (!files.length) throw new Error("offline build has no JavaScript assets to inspect");
  const forbiddenHosts = [
    "mellow-ermine-742.convex.cloud",
    "mellow-ermine-742.convex.site",
    "clerk.pakloginpak.web.id",
    "teamsplitterplp.vercel.app",
    "fonts.googleapis.com",
    "fonts.gstatic.com",
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8").toLowerCase();
    const host = forbiddenHosts.find((candidate) => source.includes(candidate));
    if (host) throw new Error(`offline build contains forbidden production endpoint: ${host}`);
    if (/\b(?:pk|sk)_(?:test|live)_[a-z0-9_-]+/i.test(source)) {
      throw new Error("Clerk key material in built JavaScript");
    }
  }
}
