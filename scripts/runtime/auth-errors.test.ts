// A sign-in can fail for two very different reasons; the browser may only repeat or refresh when it
// is told which one happened:
//   token refused (expired, forged)      → 200 + authError, the client refreshes the token once
//   key server unreachable, bad gateway  → 5xx, the client retries with the same token
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createRuntimeHttpHandler } from "../../supabase/runtime/request_handler.ts";

let server: Server;
let issuer: string;
let keysAvailable = false;
let sign: (expiresAt: number) => Promise<string>;
let handler: (request: Request) => Promise<Response>;

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  server = createServer((_req, res) => {
    res.statusCode = keysAvailable ? 200 : 503;
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  sign = (expiresAt) =>
    new SignJWT({})
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(issuer)
      .setAudience("convex")
      .setSubject("user_1")
      .setExpirationTime(expiresAt)
      .sign(privateKey);
  const sql: any = () => Promise.resolve([]);
  sql.begin = async (_mode: string, run: (tx: any) => Promise<unknown>) => run(sql);
  sql.unsafe = async () => [];
  sql.json = (value: unknown) => value;
  handler = createRuntimeHttpHandler({
    sql,
    issuer,
    production: true,
    media: { mediaUrl: "", signingKey: "" },
  });
});
afterAll(() => server.close());

const now = () => Math.floor(Date.now() / 1000);
const getMyProfile = (token: string) =>
  handler(
    new Request("https://pakloginpak.web.id/api/plp-runtime", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        kind: "query",
        path: "profiles:getMyProfile",
        args: { clerkUserId: "user_1" },
      }),
    }),
  );

describe("runtime sign-in failures", () => {
  it("answers 5xx, not 'please sign in again', while the key server is unreachable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await getMyProfile(await sign(now() + 60));
    expect(response.status).toBe(500);
    expect(await response.json()).not.toHaveProperty("errorData");
  });

  it("accepts the same member once the key server answers", async () => {
    keysAvailable = true;
    const response = await getMyProfile(await sign(now() + 60));
    expect(await response.json()).toMatchObject({ status: "success", value: null });
  });

  it("marks an expired or malformed token as an auth error", async () => {
    for (const token of [await sign(now() - 60), "bukan-token"]) {
      const response = await getMyProfile(token);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        status: "error",
        authError: true,
        errorData: "Sesi login tidak valid. Silakan login ulang.",
      });
    }
  });
});
