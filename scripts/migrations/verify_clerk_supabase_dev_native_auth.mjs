#!/usr/bin/env node
/**
 * PLP native Clerk -> Supabase DEV third-party auth verification.
 *
 * Read-only. Runs locally with a NEW ordinary Clerk TEST session token.
 * Token must be in a private chmod 600 file outside Git and the repository.
 * NEVER prints bearer tokens, user identifiers, JWKS public keys, API keys,
 * response body, or user profiles.
 *
 * A successful Data API request proves token acceptance, but not full member
 * owner / cross-owner / admin auth parity. These require separate fixtures.
 */
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";
export const CLERK_DEV_ISSUER = "https://renewing-colt-76.clerk.accounts.dev";

export function decodeJwtMetadata(jwt, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof jwt !== "string" || jwt.length > 16000) {
    throw new Error("TOKEN_FORMAT_INVALID");
  }
  const parts = jwt.split(".");
  if (parts.length !== 3 || !parts.every(Boolean)) {
    throw new Error("TOKEN_FORMAT_INVALID");
  }
  let header, claims;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("TOKEN_FORMAT_INVALID");
  }
  if (!header || !claims || Array.isArray(header) || Array.isArray(claims)) {
    throw new Error("TOKEN_FORMAT_INVALID");
  }
  const result = {
    validFormat: true,
    correctIssuer: claims.iss === CLERK_DEV_ISSUER,
    hasAuthenticatedRole: claims.role === "authenticated",
    algorithm: header.alg === "RS256" || header.alg === "ES256" ? header.alg : "UNSUPPORTED",
    hasKid: typeof header.kid === "string" && header.kid.length > 0,
    tokenFresh: typeof claims.exp === "number" && claims.exp > nowSeconds + 10 &&
      (typeof claims.nbf !== "number" || claims.nbf <= nowSeconds) &&
      (typeof claims.iat !== "number" || claims.iat <= nowSeconds + 30),
    kid: header.kid, // PRIVATE: internal comparison only, never printed
  };
  return result;
}

export function selectJwksKey(metadata, jwks) {
  if (!Array.isArray(jwks?.keys)) throw new Error("JWKS_FORMAT_INVALID");
  const key = jwks.keys.find(k => k.kid === metadata.kid);
  const correctType = metadata.algorithm === "RS256" ? "RSA" : "EC";
  return {
    matched: !!key,
    compatibleType: !!key && key.kty === correctType,
    compatibleUse: !!key && (!key.use || key.use === "sig"),
  };
}

export async function verifyClerkDevSupabaseToken({
  jwt, publishableKey, fetcher = fetch, nowSeconds = Math.floor(Date.now()/1000)
}) {
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey ?? "")) {
    throw new Error("SUPABASE_DEV_PUBLISHABLE_KEY_INVALID");
  }
  const meta = decodeJwtMetadata(jwt, nowSeconds);
  const safe = {
    target: "PLP_SUPABASE_DEV_ONLY",
    issuerMatched: meta.correctIssuer,
    roleAuthenticated: meta.hasAuthenticatedRole,
    tokenFresh: meta.tokenFresh,
    algorithmSupported: meta.algorithm !== "UNSUPPORTED",
    kidPresent: meta.hasKid,
    jwksKidMatched: false,
    jwksKeyTypeCompatible: false,
    jwksSignatureUseCompatible: false,
    supabaseHttpStatus: null,
    supabaseJwtAccepted: false,
    rowCountClass: "NOT_REQUESTED",
    passedNativeTransport: false,
  };
  // No requests when a token isn't an ordinary fresh Clerk TEST session JWT.
  if (!meta.correctIssuer || !meta.hasAuthenticatedRole ||
      !meta.tokenFresh || meta.algorithm === "UNSUPPORTED" || !meta.hasKid) {
    return safe;
  }

  const jwksResponse = await fetcher(CLERK_DEV_ISSUER + "/.well-known/jwks.json", {
    method: "GET", headers: { accept: "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(15000)
  });
  if (!jwksResponse.ok) throw new Error("CLERK_DEV_JWKS_UNAVAILABLE");
  const key = selectJwksKey(meta, await jwksResponse.json());
  safe.jwksKidMatched = key.matched;
  safe.jwksKeyTypeCompatible = key.compatibleType;
  safe.jwksSignatureUseCompatible = key.compatibleUse;
  if (!key.matched || !key.compatibleType || !key.compatibleUse) return safe;

  const restResponse = await fetcher(
    DEV_ORIGIN + "/rest/v1/plp_member_self_v1?select=convex_id&limit=2",
    {
      method: "GET",
      headers: {
        apikey: publishableKey,
        Authorization: "Bearer " + jwt,
        accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    },
  );
  safe.supabaseHttpStatus = restResponse.status;
  safe.supabaseJwtAccepted = restResponse.status === 200;
  if (safe.supabaseJwtAccepted) {
    const data = await restResponse.json();
    // This endpoint has owner-only RLS. Do not disclose returned IDs or data.
    if (!Array.isArray(data) || data.length > 1 ||
        data.some(v=>!v || typeof v !== "object" ||
           typeof v.convex_id !== "string" || Object.keys(v).length !== 1)) {
      throw new Error("PLP_AUTH_RLS_RESPONSE_UNSAFE");
    }
    safe.rowCountClass = data.length === 0 ? "NO_MATCHING_PROFILE" : "ONE_OWNER_PROFILE";
    safe.passedNativeTransport = true;
  } else {
    safe.rowCountClass = "HTTP_ERROR";
    // Deliberately never read a server response body containing unknown data.
  }
  return safe;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const tokenArg = argv.indexOf("--token-file");
  if (tokenArg < 0 || !argv[tokenArg + 1] || argv.length !== 2) {
    throw new Error("USE_PRIVATE_TOKEN_FILE_ARGUMENT");
  }
  const tokenFile = resolve(argv[tokenArg + 1]);
  const info = await stat(tokenFile);
  if (!info.isFile() || (info.mode & 0o077) !== 0) {
    throw new Error("TOKEN_FILE_MUST_BE_PRIVATE_CHMOD_600");
  }
  const jwt = (await readFile(tokenFile, "utf8")).trim();
  try {
    const status = await verifyClerkDevSupabaseToken({
      jwt,
      publishableKey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
    });
    process.stdout.write(JSON.stringify(status, null, 2) + "\n");
    if (!status.passedNativeTransport) process.exitCode = 2;
  } finally {
    // JS strings cannot be zeroized; never persist, log, or return the token.
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main();
  } catch (error) {
    const code = error instanceof Error && /^[A-Z0-9_]+$/.test(error.message)
      ? error.message : "PLP_NATIVE_AUTH_DIAGNOSTIC_FAILED";
    console.error(code);
    process.exitCode = 1;
  }
}
