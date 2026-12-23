import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Identity } from "./invoke.ts";

// Same contract Convex used: Clerk JWT template "convex" (aud "convex") from the configured issuer.
const CAMEL: Record<string, string> = {
  given_name: "givenName",
  family_name: "familyName",
  preferred_username: "preferredUsername",
  profile: "profileUrl",
  picture: "pictureUrl",
  email_verified: "emailVerified",
  phone_number: "phoneNumber",
  phone_number_verified: "phoneNumberVerified",
  updated_at: "updatedAt",
};
const RESERVED = new Set(["iss", "sub", "aud", "exp", "iat", "nbf", "jti", "azp", "sid", "nonce"]);

/** True when the token itself was refused; false when its keys could not be fetched (retryable). */
export function isTokenRejected(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return (
    typeof code === "string" &&
    /^ERR_(JWT|JWS)_|^ERR_JWKS_NO_MATCHING_KEY$|^ERR_JOSE_(ALG_NOT_ALLOWED|NOT_SUPPORTED)$/.test(code)
  );
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export async function verifyIdentity(
  authorization: string | null,
  issuer: string,
): Promise<Identity> {
  if (!authorization?.startsWith("Bearer ")) return null;
  jwks ??= createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  const { payload } = await jwtVerify(authorization.slice(7), jwks, { issuer, audience: "convex" });
  if (typeof payload.sub !== "string")
    throw Object.assign(new Error("Token has no subject"), { code: "ERR_JWT_INVALID" });
  const identity: Record<string, unknown> = {
    subject: payload.sub,
    issuer,
    tokenIdentifier: `${issuer}|${payload.sub}`,
  };
  for (const [claim, value] of Object.entries(payload)) {
    if (!RESERVED.has(claim)) identity[CAMEL[claim] ?? claim] = value;
  }
  return identity as Identity;
}
