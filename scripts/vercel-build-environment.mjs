import { pathToFileURL } from "node:url";

const PRODUCTION_SUPABASE_URL = "https://suvtgnqkjbafvaqcnpes.supabase.co";
const DEVELOPMENT_SUPABASE_URL = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PREVIEW_BACKEND_SOURCES = new Set([
  "convex",
  "supabase_dev_admin",
  "supabase_dev_rooms",
  "supabase_dev_self",
]);
const PUBLIC_SUPABASE_KEY = /^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/;

function exactHttpsOrigin(value, name) {
  let url;
  try {
    url = new URL(value ?? "");
  } catch {
    throw new Error(`${name} must be a configured HTTPS origin`);
  }
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.pathname !== "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    value !== url.origin
  ) {
    throw new Error(`${name} must be a clean HTTPS origin`);
  }
  return url;
}

const PREVIEW_VARIABLES = [
  "VITE_PLP_RUNTIME_ENVIRONMENT",
  "VITE_PLP_BACKEND_SOURCE",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_CONVEX_URL",
  "VITE_CONVEX_SITE_URL",
  "VITE_CLERK_PUBLISHABLE_KEY",
  "VITE_EXPECTED_CLERK_JWT_ISSUER_DOMAIN",
];

function requireStagingBinding(env) {
  const missing = PREVIEW_VARIABLES.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `Vercel Preview build is missing: ${missing.join(", ")}. In Vercel > Settings > Environment Variables, set the staging values for Preview on all branches, not one branch. See STAGING.md.`,
    );
  }
  if (env.VITE_PLP_RUNTIME_ENVIRONMENT !== "staging") {
    throw new Error("Vercel Preview builds must declare VITE_PLP_RUNTIME_ENVIRONMENT=staging");
  }

  const supabase = exactHttpsOrigin(env.VITE_SUPABASE_URL, "VITE_SUPABASE_URL");
  if (
    supabase.origin !== DEVELOPMENT_SUPABASE_URL ||
    !PUBLIC_SUPABASE_KEY.test(env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "") ||
    !PREVIEW_BACKEND_SOURCES.has(env.VITE_PLP_BACKEND_SOURCE ?? "")
  ) {
    throw new Error("Vercel Preview builds must use public Supabase DEV bindings.");
  }

  const cloud = exactHttpsOrigin(env.VITE_CONVEX_URL, "VITE_CONVEX_URL");
  const site = exactHttpsOrigin(env.VITE_CONVEX_SITE_URL, "VITE_CONVEX_SITE_URL");
  if (
    cloud.hostname === "mellow-ermine-742.convex.cloud" ||
    !cloud.hostname.endsWith(".convex.cloud") ||
    site.hostname !== cloud.hostname.replace(/\.convex\.cloud$/, ".convex.site")
  ) {
    throw new Error("Vercel Preview Convex bindings must identify one non-production deployment");
  }

  const key = env.VITE_CLERK_PUBLISHABLE_KEY ?? "";
  const match = key.match(/^pk_test_([A-Za-z0-9_-]+)$/);
  if (!match) {
    throw new Error("Vercel Preview builds require a Clerk test-instance publishable key");
  }

  let clerkHost;
  try {
    clerkHost = Buffer.from(match[1], "base64url").toString("utf8").replace(/\$$/, "");
  } catch {
    throw new Error("VITE_CLERK_PUBLISHABLE_KEY has an invalid encoded host");
  }
  const issuer = exactHttpsOrigin(
    env.VITE_EXPECTED_CLERK_JWT_ISSUER_DOMAIN,
    "VITE_EXPECTED_CLERK_JWT_ISSUER_DOMAIN",
  );
  if (!clerkHost || issuer.hostname !== clerkHost) {
    throw new Error("Clerk test publishable key and expected staging issuer must match");
  }
}

export function validateVercelBuildEnvironment(env = process.env) {
  if (env.VITE_PLP_RUNTIME_URL !== undefined) {
    const value = env.VITE_PLP_RUNTIME_URL;
    const validPath = value === "/api/plp-runtime";
    const validSupabase = value === "https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-runtime";
    if (!validPath && !validSupabase) throw new Error("VITE_PLP_RUNTIME_URL must be /api/plp-runtime or the canonical PROD Supabase runtime endpoint.");
  }
  if (env.VERCEL_ENV === "preview") {
    requireStagingBinding(env);
    return { environment: "staging" };
  }

  if (env.VERCEL_ENV === "production") {
    const serverlessRuntime = env.VITE_PLP_RUNTIME_URL === "/api/plp-runtime";
    if (env.VITE_PLP_BACKEND_SOURCE !== (serverlessRuntime ? "vercel_neon" : "supabase_prod_core")) {
      throw new Error(serverlessRuntime
        ? "Production Vercel serverless runtime requires VITE_PLP_BACKEND_SOURCE=vercel_neon."
        : "Production Vercel builds must use Supabase PROD core.");
    }
    if (
      env.VITE_PLP_RUNTIME_ENVIRONMENT !== "production" ||
      !/^pk_live_[A-Za-z0-9_-]+$/.test(env.VITE_CLERK_PUBLISHABLE_KEY ?? "") ||
      (serverlessRuntime && env.VITE_PLP_CONVEX_RUNTIME !== "enabled")
    ) {
      throw new Error("Production runtime or Clerk bindings are invalid.");
    }
    if (!serverlessRuntime) {
      const origin = exactHttpsOrigin(env.VITE_SUPABASE_URL, "VITE_SUPABASE_URL");
      if (
        origin.origin !== PRODUCTION_SUPABASE_URL ||
        !PUBLIC_SUPABASE_KEY.test(env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "")
      ) {
        throw new Error("Production Supabase+Clerk core bindings are invalid.");
      }
    }
    return { environment: "production", backend: env.VITE_PLP_BACKEND_SOURCE };
  }

  return { environment: "local" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(validateVercelBuildEnvironment()));
}
