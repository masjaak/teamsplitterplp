const PRODUCTION_CONVEX_URL = "https://mellow-ermine-742.convex.cloud";
const PRODUCTION_SITE_URL = "https://mellow-ermine-742.convex.site";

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

function requireStagingBinding(env) {
  if (env.VITE_PLP_RUNTIME_ENVIRONMENT !== "staging") {
    throw new Error("Vercel Preview builds must declare VITE_PLP_RUNTIME_ENVIRONMENT=staging");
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
  if (env.VERCEL_ENV === "preview") {
    requireStagingBinding(env);
    return { environment: "staging" };
  }

  if (env.VERCEL_ENV === "production") {
    if (env.VITE_PLP_BACKEND_SOURCE === "supabase_prod_core") {
      const origin = exactHttpsOrigin(env.VITE_SUPABASE_URL, "VITE_SUPABASE_URL");
      if (env.VITE_PLP_RUNTIME_ENVIRONMENT !== "production" ||
        origin.origin !== "https://suvtgnqkjbafvaqcnpes.supabase.co" ||
        !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(
          env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "",
        ) ||
        !/^pk_live_[A-Za-z0-9_-]+$/.test(env.VITE_CLERK_PUBLISHABLE_KEY ?? "")
      ) {
        throw new Error("Production Supabase+Clerk core bindings are invalid.");
      }
      return { environment: "production", backend: "supabase_prod_core" };
    }
    if (
      env.VITE_PLP_RUNTIME_ENVIRONMENT !== "production" ||
      env.VITE_CONVEX_URL !== PRODUCTION_CONVEX_URL ||
      env.VITE_CONVEX_SITE_URL !== PRODUCTION_SITE_URL
    ) {
      throw new Error(
        "Production Vercel build must explicitly match the verified production bindings",
      );
    }
    return { environment: "production" };
  }

  return { environment: "local" };
}
