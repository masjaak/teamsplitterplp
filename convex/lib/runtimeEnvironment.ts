import { ConvexError } from "convex/values";

declare const process: { env: RuntimeEnvironmentInput };

export type RuntimeEnvironment = "production" | "staging" | "development" | "unknown";
export type RuntimeEnvironmentInput = Record<string, string | undefined>;

const PRODUCTION_CLOUD_URL = "https://mellow-ermine-742.convex.cloud";
const PRODUCTION_SITE_URL = "https://mellow-ermine-742.convex.site";
const PRODUCTION_APP_ORIGIN = "https://pakloginpak.web.id";
const PRODUCTION_HOSTS = new Set(["pakloginpak.web.id", "teamsplitterplp.vercel.app"]);
const RUNTIME_IDENTITY_ENV_KEYS = [
  "PLP_RUNTIME_ENVIRONMENT",
  "PLP_EXPECTED_CONVEX_CLOUD_URL",
  "PLP_EXPECTED_CONVEX_SITE_URL",
  "CONVEX_CLOUD_URL",
  "CONVEX_SITE_URL",
] as const;
let cachedProcessEnvironmentKey: string | undefined;
let cachedProcessEnvironment: RuntimeEnvironment | undefined;

function cleanHttpsOrigin(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      value !== url.origin
    ) {
      return undefined;
    }
    return url.origin;
  } catch {
    return undefined;
  }
}

function cleanDevelopmentOrigin(value: string | undefined) {
  if (value?.startsWith("http://")) {
    try {
      const url = new URL(value);
      if (
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(url.hostname) &&
        !url.username &&
        !url.password &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash &&
        value === url.origin
      ) {
        return url.origin;
      }
    } catch {
      return undefined;
    }
    return undefined;
  }
  return cleanHttpsOrigin(value);
}

function cleanConvexEndpoint(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      value !== url.origin ||
      (url.protocol === "http:" && !["localhost", "127.0.0.1"].includes(url.hostname))
    ) {
      return undefined;
    }
    return url.origin;
  } catch {
    return undefined;
  }
}

function hasMatchedConvexBindings(env: RuntimeEnvironmentInput) {
  const expectedCloud = cleanConvexEndpoint(env.PLP_EXPECTED_CONVEX_CLOUD_URL);
  const expectedSite = cleanConvexEndpoint(env.PLP_EXPECTED_CONVEX_SITE_URL);
  const actualCloud = cleanConvexEndpoint(env.CONVEX_CLOUD_URL);
  const actualSite = cleanConvexEndpoint(env.CONVEX_SITE_URL);
  return Boolean(
    expectedCloud && expectedSite && actualCloud === expectedCloud && actualSite === expectedSite,
  );
}

export function getRuntimeEnvironment(
  env: RuntimeEnvironmentInput = process.env,
): RuntimeEnvironment {
  const isProcessEnvironment = env === process.env;
  const cacheKey = isProcessEnvironment
    ? RUNTIME_IDENTITY_ENV_KEYS.map((key) => env[key] ?? "").join("\u0000")
    : undefined;
  if (
    isProcessEnvironment &&
    cacheKey === cachedProcessEnvironmentKey &&
    cachedProcessEnvironment
  ) {
    return cachedProcessEnvironment;
  }

  let runtime: RuntimeEnvironment = "unknown";
  if (!hasMatchedConvexBindings(env)) {
    if (isProcessEnvironment) {
      cachedProcessEnvironmentKey = cacheKey;
      cachedProcessEnvironment = runtime;
    }
    return runtime;
  }

  const cloud = cleanConvexEndpoint(env.CONVEX_CLOUD_URL);
  const site = cleanConvexEndpoint(env.CONVEX_SITE_URL);
  const isKnownProduction = cloud === PRODUCTION_CLOUD_URL && site === PRODUCTION_SITE_URL;
  const declaration = env.PLP_RUNTIME_ENVIRONMENT;

  if (declaration === "production") runtime = isKnownProduction ? "production" : "unknown";
  else if (isKnownProduction) runtime = "unknown";
  else if (declaration === "staging") runtime = "staging";
  else if (declaration === "development") runtime = "development";

  if (isProcessEnvironment) {
    cachedProcessEnvironmentKey = cacheKey;
    cachedProcessEnvironment = runtime;
  }
  return runtime;
}

function isProductionOrigin(value: string) {
  const hostname = new URL(value).hostname.toLowerCase();
  return (
    PRODUCTION_HOSTS.has(hostname) ||
    hostname === "www.pakloginpak.web.id" ||
    hostname.endsWith(".pakloginpak.web.id")
  );
}

export function resolveApplicationOrigin(env: RuntimeEnvironmentInput = process.env): string {
  const runtime = getRuntimeEnvironment(env);
  if (runtime === "unknown") {
    throw new ConvexError("Runtime environment is not verified; APP_ORIGIN cannot be resolved.");
  }
  const parseOrigin = runtime === "development" ? cleanDevelopmentOrigin : cleanHttpsOrigin;
  const configured = parseOrigin(env.APP_ORIGIN);
  const expected = parseOrigin(env.PLP_EXPECTED_APP_ORIGIN);
  if (!configured || !expected || configured !== expected) {
    const runtimeLabel = runtime === "staging" ? "staging " : "";
    throw new ConvexError(
      `Required ${runtimeLabel}APP_ORIGIN and PLP_EXPECTED_APP_ORIGIN must be valid matching HTTPS origins.`,
    );
  }
  if (runtime === "production") {
    if (configured !== PRODUCTION_APP_ORIGIN) {
      throw new ConvexError("Production APP_ORIGIN must match the verified production domain.");
    }
    return configured;
  }
  if (isProductionOrigin(configured)) {
    throw new ConvexError("Staging and development APP_ORIGIN cannot use a production alias.");
  }
  return configured;
}

function hasMatchedClerkIssuer(env: RuntimeEnvironmentInput) {
  try {
    return Boolean(resolveClerkJwtIssuer(env));
  } catch {
    return false;
  }
}

export function resolveClerkJwtIssuer(env: RuntimeEnvironmentInput = process.env) {
  const issuer = cleanHttpsOrigin(env.CLERK_JWT_ISSUER_DOMAIN);
  if (!issuer) throw new ConvexError("CLERK_JWT_ISSUER_DOMAIN must be a valid HTTPS origin.");

  if (env.PLP_RUNTIME_ENVIRONMENT === "staging" || env.PLP_RUNTIME_ENVIRONMENT === "production") {
    const expectedIssuer = cleanHttpsOrigin(env.PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN);
    if (!expectedIssuer || issuer !== expectedIssuer) {
      throw new ConvexError(
        "CLERK_JWT_ISSUER_DOMAIN must match PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN in hosted environments.",
      );
    }
  }
  return issuer;
}

export function isExternalSideEffectsEnabled(env: RuntimeEnvironmentInput = process.env) {
  if (
    getRuntimeEnvironment(env) !== "production" ||
    env.PLP_SIDE_EFFECTS_MODE !== "production" ||
    !hasMatchedClerkIssuer(env)
  ) {
    return false;
  }
  try {
    return resolveApplicationOrigin(env) === PRODUCTION_APP_ORIGIN;
  } catch {
    return false;
  }
}

export function isHermesBridgeEnabled(env: RuntimeEnvironmentInput = process.env) {
  return isExternalSideEffectsEnabled(env) || isControlledLocalTest(env);
}

export function isNotificationOperationEnabled(env: RuntimeEnvironmentInput = process.env) {
  return isExternalSideEffectsEnabled(env) || isControlledLocalTest(env);
}

export function requireHermesBridgeEnabled(env: RuntimeEnvironmentInput = process.env) {
  if (!isHermesBridgeEnabled(env)) {
    throw new ConvexError("Hermes integration is disabled outside verified production.");
  }
}

export function isCronRegistrationEnabled(env: RuntimeEnvironmentInput = process.env) {
  return isExternalSideEffectsEnabled(env) && env.PLP_CRON_MODE === "production";
}

export function isControlledLocalTest(env: RuntimeEnvironmentInput = process.env) {
  return (
    env.NODE_ENV === "test" &&
    env.PLP_TEST_AUTOMATION === "enabled" &&
    env.PLP_SIDE_EFFECTS_MODE === "disabled" &&
    getRuntimeEnvironment(env) === "development"
  );
}

export function isAutomationExecutionEnabled(env: RuntimeEnvironmentInput = process.env) {
  return isControlledLocalTest(env) || isCronRegistrationEnabled(env);
}
