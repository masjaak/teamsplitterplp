export const RELEASE_SCOPES = new Set(["HERMES_ONLY", "PUBLIC_UI_CHANGE"]);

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

export function assertReleaseScope(scope, changedFiles = []) {
  if (!RELEASE_SCOPES.has(scope)) {
    fail(`RELEASE_SCOPE must be HERMES_ONLY or PUBLIC_UI_CHANGE; received ${scope || "(missing)"}`);
  }

  const publicChanges = changedFiles.filter(isPublicVisualFile);
  if (scope === "HERMES_ONLY" && publicChanges.length > 0) {
    fail(`ERROR: Hermes-only release modifies public homepage surface: ${publicChanges.join(", ")}`);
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
  if (project?.projectId !== contract.vercel.projectId || project?.orgId !== contract.vercel.orgId) {
    fail("FAIL CLOSED: wrong Vercel production project or team");
  }
}

export function assertPublicSourceContract({ routeSource, componentSource, stylesheet, legacyPaths }) {
  if (!routeSource.includes('import { PublicLanding } from "@/components/PublicLanding"')) {
    fail("FAIL CLOSED: / does not import the canonical PublicLanding route component");
  }
  if (!routeSource.includes("return <PublicLanding />")) {
    fail("FAIL CLOSED: / does not render the canonical PublicLanding route component");
  }
  for (const marker of [
    'data-landing-v3-structure="true"',
    "plp-opening-frame",
    "plp-team-strip",
    "plp-community-section",
    "plp-map-stage",
    "plp-public-cta",
    "Tempat mabar yang santai, rapi, dan solid.",
    "Sebaran member, tanpa buka data pribadi.",
    "Yang sering ditanya sebelum login.",
    "Siap login bareng PLP?",
  ]) {
    if (!componentSource.includes(marker)) fail(`FAIL CLOSED: missing public marker ${marker}`);
  }
  for (const marker of [".plp-public", ".plp-team-strip", "@keyframes plp-hero-team-orbit"]) {
    if (!stylesheet.includes(marker)) fail(`FAIL CLOSED: missing public stylesheet marker ${marker}`);
  }
  if (legacyPaths.length > 0) {
    fail(`FAIL CLOSED: legacy public homepage path is present: ${legacyPaths.join(", ")}`);
  }
}

export function assertSingleRootRoute({ routeTreeSource, routeFiles, legacyPaths }) {
  const rootImports = routeTreeSource.match(/from ['"]\.\/routes\/index['"]/g) ?? [];
  if (rootImports.length !== 1 || routeFiles.filter((file) => file === "src/routes/index.tsx").length !== 1) {
    fail("FAIL CLOSED: public root route has more than one generated implementation");
  }
  if (legacyPaths.length > 0) fail(`FAIL CLOSED: legacy root route is reachable or present: ${legacyPaths.join(", ")}`);
}

export function assertArtifactContract({ indexHtml, artifactText, contract }) {
  if (!indexHtml.includes("data-landing-v3-structure")) {
    fail("FAIL CLOSED: built / artifact does not contain the canonical V3 homepage");
  }
  for (const marker of contract.public.artifactMarkers) {
    if (!artifactText.includes(marker)) fail(`FAIL CLOSED: built artifact is missing ${marker}`);
  }
  for (const token of contract.public.forbiddenLegacyTokens) {
    if (artifactText.includes(token)) fail(`FAIL CLOSED: legacy homepage token reached the build: ${token}`);
  }
}

export function assertCleanWorktree(status) {
  if (status.trim()) fail(`FAIL CLOSED: production worktree is not clean:\n${status}`);
}
