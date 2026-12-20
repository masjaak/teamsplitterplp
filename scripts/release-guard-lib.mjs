import { isDeepStrictEqual } from "node:util";

export const RELEASE_SCOPES = new Set(["HERMES_ONLY", "ADMIN_FEATURE_FIX", "PUBLIC_UI_CHANGE"]);

export const PUBLIC_VISUAL_FILES = [
  "src/routes/index.tsx",
  "src/components/PublicLanding.tsx",
  "src/features/landing/",
  "src/styles.css",
  "src/routes/__root.tsx",
  "src/lib/root-hydration-state.ts",
  "vite.config.ts",
  "vercel.json",
  "public/sw.js",
];

function fail(message) {
  throw new Error(message);
}

export function isPublicVisualFile(file) {
  return PUBLIC_VISUAL_FILES.some((entry) => file === entry || file.startsWith(entry));
}

function isVerifiedAnalyticsCspChange({ beforeConfig, afterConfig } = {}) {
  if (!beforeConfig || !afterConfig) return false;
  const copy = structuredClone(afterConfig);
  const policies = (config) =>
    (config.headers ?? []).flatMap((rule) =>
      (rule.headers ?? []).filter((header) => header.key === "Content-Security-Policy"),
    );
  const before = policies(beforeConfig);
  const after = policies(copy);
  if (before.length !== 1 || after.length !== 1) return false;
  if (typeof before[0].value !== "string" || typeof after[0].value !== "string") return false;
  const additions = {
    "script-src": "https://static.cloudflareinsights.com",
    "connect-src": "https://cloudflareinsights.com",
  };
  const policy = (value, extend) =>
    value.split(";").map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/);
      if (extend && additions[name]) sources.push(additions[name]);
      return [name, ...sources.sort()];
    });
  if (!isDeepStrictEqual(policy(before[0].value, true), policy(after[0].value, false)))
    return false;
  after[0].value = before[0].value;
  return isDeepStrictEqual(beforeConfig, copy);
}

// vercel.json keys that configure serverless functions only, never the built public output.
const SERVER_ONLY_CONFIG_KEYS = ["regions", "functions", "schedules"];

function isServerOnlyConfigChange({ beforeConfig, afterConfig } = {}) {
  if (!beforeConfig || !afterConfig) return false;
  const publicPart = (config) =>
    Object.fromEntries(
      Object.entries(config).filter(([key]) => !SERVER_ONLY_CONFIG_KEYS.includes(key)),
    );
  return isDeepStrictEqual(publicPart(beforeConfig), publicPart(afterConfig));
}

// Server-only Hub API rewrites, in this order, may lead the rewrite list; nothing else may change.
const HUB_REWRITES = [
  { source: "/api/hub/members", destination: "/api/plp-hub-members.ts" },
  { source: "/api/hub/profile", destination: "/api/plp-hub-profile.ts" },
  { source: "/api/hub/link", destination: "/api/plp-hub-link.ts" },
];
const withoutHubRewrites = (config) => {
  const rewrites = [...config.rewrites];
  for (const hub of HUB_REWRITES) if (isDeepStrictEqual(rewrites[0], hub)) rewrites.shift();
  return { ...config, rewrites };
};

function isHubFeedRewrite({ beforeConfig, afterConfig } = {}) {
  if (
    !beforeConfig ||
    !afterConfig ||
    !Array.isArray(beforeConfig.rewrites) ||
    !Array.isArray(afterConfig.rewrites)
  )
    return false;
  return isDeepStrictEqual(withoutHubRewrites(afterConfig), withoutHubRewrites(beforeConfig));
}

export function assertReleaseScope(scope, changedFiles = [], configChange) {
  if (!RELEASE_SCOPES.has(scope)) {
    fail(
      `RELEASE_SCOPE must be HERMES_ONLY, ADMIN_FEATURE_FIX, or PUBLIC_UI_CHANGE; received ${scope || "(missing)"}`,
    );
  }

  const publicChanges = changedFiles.filter(
    (file) =>
      isPublicVisualFile(file) &&
      !(
        file === "vercel.json" &&
        scope === "ADMIN_FEATURE_FIX" &&
        (isVerifiedAnalyticsCspChange(configChange) ||
          isServerOnlyConfigChange(configChange) ||
          isHubFeedRewrite(configChange))
      ),
  );
  if (scope !== "PUBLIC_UI_CHANGE" && publicChanges.length > 0) {
    const label = scope === "HERMES_ONLY" ? "Hermes-only" : "non-public-UI";
    fail(`ERROR: ${label} release modifies public homepage surface: ${publicChanges.join(", ")}`);
  }
  return publicChanges;
}

export function assertDeploymentIdentity({ cwd, contract, remote, branch, project }) {
  if (cwd !== contract.canonicalWorktree) {
    fail(`FAIL CLOSED: production release must run from ${contract.canonicalWorktree}; got ${cwd}`);
  }
  if (remote !== contract.remote) {
    fail(`FAIL CLOSED: unexpected Git remote: ${remote}`);
  }
  if (branch !== contract.canonicalBranch) {
    fail(`FAIL CLOSED: unexpected release branch: ${branch}`);
  }
  if (
    project?.projectId !== contract.vercel.projectId ||
    project?.orgId !== contract.vercel.orgId
  ) {
    fail("FAIL CLOSED: wrong Vercel production project or team");
  }
}

export function assertPublicSourceContract({
  routeSource,
  componentSource,
  componentSources = [],
  stylesheet,
  legacyPaths,
}) {
  if (!routeSource.includes('import { PublicLanding } from "@/components/PublicLanding"')) {
    fail("FAIL CLOSED: / does not import the canonical PublicLanding route component");
  }
  if (!routeSource.includes("return <PublicLanding />")) {
    fail("FAIL CLOSED: / does not render the canonical PublicLanding route component");
  }
  const composedComponentSource = [componentSource, ...componentSources].join("\n");
  for (const marker of [
    'data-landing-v3-structure="true"',
    "<HallPortal",
    "<CommunityEditorial",
    "<LandingActivityCards",
    "<LandingPhotoStories",
    "<CommunityMap",
    "<LandingChampions",
    "<MerchandiseEditorial",
    "<EditorialReviews",
    "<FinalCta",
    "<PublicFooter",
    "Selesai urusan.",
    "BESOK SIBUK LAGI.",
  ]) {
    const present = marker.startsWith("<")
      ? new RegExp(`${marker}(?=[\\s/>])`).test(composedComponentSource)
      : composedComponentSource.includes(marker);
    if (!present) {
      fail(`FAIL CLOSED: missing public marker ${marker}`);
    }
  }
  for (const marker of [
    ".plp-public",
    ".plp-hall-portal-hero",
    ".plp-photo-selectors",
    ".plp-closing",
  ]) {
    if (!stylesheet.includes(marker))
      fail(`FAIL CLOSED: missing public stylesheet marker ${marker}`);
  }
  if (legacyPaths.length > 0) {
    fail(`FAIL CLOSED: legacy public homepage path is present: ${legacyPaths.join(", ")}`);
  }
}

export function assertSingleRootRoute({ routeTreeSource, routeFiles, legacyPaths }) {
  const rootImports = routeTreeSource.match(/from ['"]\.\/routes\/index['"]/g) ?? [];
  if (
    rootImports.length !== 1 ||
    routeFiles.filter((file) => file === "src/routes/index.tsx").length !== 1
  ) {
    fail("FAIL CLOSED: public root route has more than one generated implementation");
  }
  if (legacyPaths.length > 0)
    fail(`FAIL CLOSED: legacy root route is reachable or present: ${legacyPaths.join(", ")}`);
}

export function assertArtifactContract({ indexHtml, artifactText, contract }) {
  if (!indexHtml.includes("data-landing-v3-structure")) {
    fail("FAIL CLOSED: built / artifact does not contain the canonical V3 homepage");
  }
  for (const marker of contract.public.artifactMarkers) {
    if (!artifactText.includes(marker)) fail(`FAIL CLOSED: built artifact is missing ${marker}`);
  }
  for (const token of contract.public.forbiddenLegacyTokens) {
    if (artifactText.includes(token))
      fail(`FAIL CLOSED: legacy homepage token reached the build: ${token}`);
  }
}

export function assertCleanWorktree(status) {
  if (status.trim()) fail(`FAIL CLOSED: production worktree is not clean:\n${status}`);
}

export function assertFeatureDependencyContract({ registry, read, exists }) {
  if (!registry || registry.version !== 1 || !Array.isArray(registry.features)) {
    fail("FAIL CLOSED: feature dependency registry is invalid");
  }
  for (const path of registry.deadPaths ?? []) {
    if (exists(path)) fail(`FAIL CLOSED: proven-dead path is present: ${path}`);
  }
  for (const feature of registry.features) {
    if (feature.routeFile) {
      if (!exists(feature.routeFile)) {
        fail(`FAIL CLOSED: feature ${feature.id} route file is missing: ${feature.routeFile}`);
      }
      const routeSource = read(feature.routeFile);
      const [pagePath, pageSymbol] = (feature.pageEntry ?? "").split("#");
      if (!pagePath || !pageSymbol || !exists(pagePath) || !routeSource.includes(pageSymbol)) {
        fail(
          `FAIL CLOSED: feature ${feature.id} route is not wired to its page: ${feature.pageEntry}`,
        );
      }
      const pageSource = read(pagePath);
      for (const marker of ["CommunitySettingsAccessGate", "CommunityForm"]) {
        if (!pageSource.includes(marker)) {
          fail(
            `FAIL CLOSED: feature ${feature.id} page is not wired to the canonical implementation: ${marker}`,
          );
        }
      }
    }
    for (const entry of [feature.frontendEntry, feature.handler]) {
      const [path, symbol] = entry.split("#");
      if (!exists(path)) fail(`FAIL CLOSED: feature ${feature.id} source is missing: ${path}`);
      if (symbol && !read(path).includes(symbol)) {
        fail(`FAIL CLOSED: feature ${feature.id} source symbol is missing: ${entry}`);
      }
    }

    const frontendSource = read(feature.frontendEntry.split("#")[0]);
    for (const call of feature.frontendCalls ?? []) {
      if (!frontendSource.includes(call)) {
        fail(`FAIL CLOSED: feature ${feature.id} frontend/backend call is missing: ${call}`);
      }
    }

    const generatedApi = read("convex/_generated/api.d.ts");
    const schemaSource = read("convex/schema.ts");
    for (const reference of feature.backendFunctions ?? []) {
      const [moduleName, functionName] = reference.split(":");
      const backendPath = `convex/${moduleName}.ts`;
      if (!exists(backendPath)) {
        fail(`FAIL CLOSED: feature ${feature.id} backend module is missing: ${backendPath}`);
      }
      if (!new RegExp(`export\\s+const\\s+${functionName}\\s*=`).test(read(backendPath))) {
        fail(`FAIL CLOSED: feature ${feature.id} backend function is missing: ${reference}`);
      }
      if (!generatedApi.includes(`import type * as ${moduleName} from "../${moduleName}.js"`)) {
        fail(`FAIL CLOSED: feature ${feature.id} generated API module is missing: ${moduleName}`);
      }
    }

    if (feature.schema) {
      for (const field of feature.schema.split(/[.[\]]+/).filter(Boolean)) {
        if (!schemaSource.includes(field)) {
          fail(`FAIL CLOSED: feature ${feature.id} schema field is missing: ${feature.schema}`);
        }
      }
    }
    if (feature.storage === "Convex _storage") {
      const storageSourcePaths = feature.storageSources ?? [backendPath];
      for (const path of storageSourcePaths) {
        if (!exists(path)) {
          fail(`FAIL CLOSED: feature ${feature.id} storage source is missing: ${path}`);
        }
      }
      const storageSource = storageSourcePaths.map(read).join("\n");
      for (const marker of ["ctx.storage.generateUploadUrl", "ctx.storage.getUrl"]) {
        if (!storageSource.includes(marker)) {
          fail(
            `FAIL CLOSED: feature ${feature.id} has no active storage implementation: ${marker}`,
          );
        }
      }
    }
  }
}
