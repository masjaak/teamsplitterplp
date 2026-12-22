// Request handlers for the Hub endpoints. DB and auth are injected so the HTTP contract is testable;
// the Postgres and Clerk wiring lives in api/plp-hub-profile.ts and api/plp-hub-link.ts.
import { normalizePlpPhone } from "../convex/lib/phoneIdentity.ts";
import { resolveMlbbIdentity } from "../src/lib/mlbb-identity.ts";
import {
  buildHubLinkUrl,
  decideProfileWriteback,
  parseHubProfile,
  proposeIdentityUpdate,
  type UpdateRequest,
  verifyProfileSignature,
} from "./plp-hub-integration.ts";

type Payload = Record<string, unknown>;
export type ProfileStore = {
  transaction<T>(
    fn: (tx: {
      /** eligible (verified, not blocked, not deactivated) profile payload, row-locked; null otherwise */
      load(memberId: string): Promise<Payload | null>;
      mlbbIdTakenByOther(memberId: string, gameId: string): Promise<boolean>;
      nicknameTakenByOther(memberId: string, nickname: string): Promise<boolean>;
      save(memberId: string, payload: Payload): Promise<void>;
      /** the member's open profileUpdateRequests row, row-locked; null when there is none */
      openUpdateRequest(memberId: string): Promise<UpdateRequest | null>;
      /** inserts when the row has no _id yet, replaces it otherwise */
      saveUpdateRequest(request: UpdateRequest): Promise<void>;
    }) => Promise<T>,
  ): Promise<T>;
};

const MAX_BODY_BYTES = 4096;
const noStore = { "Cache-Control": "no-store" };
const reply = (status: number, body?: unknown) =>
  body === undefined
    ? new Response(null, { status, headers: noStore })
    : Response.json(body, { status, headers: noStore });
const usableSecret = (secret: string | undefined): secret is string =>
  !!secret && secret.length >= 32;

export async function handleHubProfile(
  request: Request,
  deps: { secret: string | undefined; store: ProfileStore; now: () => number },
) {
  if (request.method !== "POST") return reply(405);
  if (!usableSecret(deps.secret)) return reply(503, { error: "Integration unavailable" });
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return reply(413);
  const now = deps.now();
  const signed = verifyProfileSignature(
    deps.secret,
    request.headers.get("x-plp-time"),
    request.headers.get("x-plp-signature"),
    raw,
    now,
  );
  if (!signed) return reply(401);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return reply(400, { error: "Invalid JSON" });
  }
  const action = parsed as { operation?: unknown; member_id?: unknown } | null;
  if (action?.operation === "read") {
    const mid = action.member_id;
    if (typeof mid !== "string" || !mid.trim() || mid.length > 64) return reply(400);
    return deps.store.transaction(async (tx) => {
      const p = await tx.load(mid);
      if (!p) return reply(404);
      const { mlbbId, mlbbServerId } = resolveMlbbIdentity(p);
      const role = (v: unknown) => (v === "Gold" ? "Gold Lane" : v);
      const heroes = (p.hubProfile as { heroes?: unknown })?.heroes;
      return reply(200, {
        member_id: mid,
        nickname: p.ingameNicknameDisplay || p.ingameNickname || p.displayName || null,
        game_id: mlbbId && /^\d{1,16}$/.test(mlbbId) ? mlbbId : null,
        server_id: mlbbServerId && /^\d{1,8}$/.test(mlbbServerId) ? mlbbServerId : null,
        wa: normalizePlpPhone(p.whatsappPhoneNormalized) ?? normalizePlpPhone(p.whatsappName),
        role: role(p.mainRole),
        cad: role(p.secondaryRole),
        heroes: Array.isArray(heroes)
          ? heroes.filter((h) => typeof h === "string").slice(0, 3)
          : [],
      });
    });
  }
  const incoming = parseHubProfile(parsed);
  if (!incoming) return reply(400, { error: "Invalid profile" });

  return deps.store.transaction(async (tx) => {
    const current = await tx.load(incoming.memberId);
    if (!current) return reply(404, { error: "Unknown member" });
    const ownIds = [current.mlbbId, current.mobileLegendId];
    if (
      incoming.gameId &&
      !ownIds.includes(incoming.gameId) &&
      (await tx.mlbbIdTakenByOther(incoming.memberId, incoming.gameId))
    )
      return reply(409, { error: "MLBB ID belongs to another member" });
    const decision = decideProfileWriteback(current, incoming, now);
    if (decision.state === "invalid") return reply(400, { error: "Version is in the future" });
    if (decision.state === "outdated") return reply(200, { status: "outdated" });
    const identity = proposeIdentityUpdate(
      current,
      incoming,
      await tx.openUpdateRequest(incoming.memberId),
      !!incoming.nickname && (await tx.nicknameTakenByOther(incoming.memberId, incoming.nickname)),
      now,
    );
    await tx.save(incoming.memberId, decision.next);
    if (identity.state !== "none") await tx.saveUpdateRequest(identity.request);
    return reply(200, {
      status: "saved",
      rolesApplied: decision.rolesApplied,
      identity: identity.state,
    });
  });
}

export async function handleHubLink(
  request: Request,
  deps: {
    secret: string | undefined;
    now: () => number;
    nonce: () => string;
    /** Clerk user id from a verified session token, or null */
    verify(authorization: string | null): Promise<string | null>;
    findEligibleProfileId(clerkUserId: string): Promise<string | null>;
  },
) {
  if (request.method !== "POST") return reply(405);
  if (!usableSecret(deps.secret)) return reply(503, { error: "Integration unavailable" });
  const clerkUserId = await deps.verify(request.headers.get("authorization")).catch(() => null);
  if (!clerkUserId) return reply(401);
  const memberId = await deps.findEligibleProfileId(clerkUserId);
  if (!memberId) return reply(404, { error: "Akun ini belum menjadi member PLP terverifikasi." });
  return reply(200, { url: buildHubLinkUrl(deps.secret, memberId, deps.now(), deps.nonce()) });
}

/** Node glue that reads the raw body stream itself: the profile signature covers the exact bytes,
 * so the parsed `req.body` from the platform helpers must not be used. */
export function nodeHandler(handle: (request: Request) => Promise<Response>) {
  return async (
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse,
  ) => {
    let response: Response;
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      if (req.method === "POST") {
        for await (const chunk of req) {
          size += chunk.length;
          if (size > MAX_BODY_BYTES * 2) break;
          chunks.push(Buffer.from(chunk));
        }
      }
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
      }
      response = await handle(
        new Request(new URL(req.url ?? "/", "https://localhost"), {
          method: req.method ?? "GET",
          headers,
          body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
        }),
      );
    } catch (error) {
      console.error("hub endpoint failed", error instanceof Error ? error.name : "unknown");
      response = reply(500);
    }
    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.end(Buffer.from(await response.arrayBuffer()));
  };
}
