// Contract with PLP Hub (matimaneh/plp-hub docs/integrasi-web-lama.md). One shared secret,
// PLP_SHARED_SECRET, signs all three: email_hash in the member feed, the "Hubungkan ke PLP HUB"
// link, and profile writes from Hub. TeamSplitter owns identity; Hub only adds a profile snapshot.
import { createHmac, timingSafeEqual } from "node:crypto";
import { resolveMlbbIdentity } from "../src/lib/mlbb-identity.ts";

export const HUB_ORIGIN = "https://plp-hub.pakloginpak.workers.dev";
const MAX_CLOCK_SKEW_MS = 5 * 60_000;
const LINK_TTL_MS = 10 * 60_000;
// Hub spells one lane "Gold Lane"; TeamSplitter PROFILE_ROLES says "Gold".
const ROLE_FROM_HUB: Record<string, string> = {
  EXP: "EXP",
  Jungle: "Jungle",
  Mid: "Mid",
  "Gold Lane": "Gold",
  Roam: "Roam",
};

export const emailHash = (secret: string, email: string) =>
  createHmac("sha256", secret).update(`email:${email.trim().toLowerCase()}`).digest("hex");

export function buildHubLinkUrl(secret: string, memberId: string, now: number, nonce: string) {
  const isi = Buffer.from(
    JSON.stringify({ mid: memberId, exp: now + LINK_TTL_MS, n: nonce }),
  ).toString("base64url");
  const ttd = createHmac("sha256", secret).update(`hubung:${isi}`).digest("base64url");
  return `${HUB_ORIGIN}/?hubungkan=${isi}.${ttd}`;
}

export function verifyProfileSignature(
  secret: string,
  time: string | null,
  signature: string | null,
  rawBody: string,
  now: number,
) {
  if (!time || !/^\d{1,16}$/.test(time) || !signature || !/^[a-f0-9]{64}$/.test(signature))
    return false;
  if (Math.abs(now - Number(time)) > MAX_CLOCK_SKEW_MS) return false;
  const expected = createHmac("sha256", secret).update(`profil:${time}:${rawBody}`).digest();
  return timingSafeEqual(Buffer.from(signature, "hex"), expected);
}

export type HubProfile = {
  memberId: string;
  nickname?: string;
  gameId?: string;
  serverId?: string;
  roles: [string, string];
  heroes?: string[];
  updatedAt: number;
};

const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max ? value.trim() : null;
const digits = (value: unknown, max: number) =>
  typeof value === "string" && new RegExp(`^\\d{1,${max}}$`).test(value) ? value : null;

/** Validates a Hub profile body. WhatsApp is accepted on the wire but never returned: TeamSplitter
 * keeps its own WhatsApp number, which Hermes group verification depends on. Unknown keys (e.g. tier)
 * are never read, so Hub can add optional fields without breaking writes. */
export function parseHubProfile(body: unknown): HubProfile | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const memberId = text(b.member_id, 64);
  const nickname = text(b.nickname, 32);
  const gameId = digits(b.game_id, 16);
  const serverId = digits(b.server_id, 8);
  const updatedAt = typeof b.updated_at === "string" ? Date.parse(b.updated_at) : Number.NaN;
  const roles = Array.isArray(b.roles)
    ? b.roles.map((r) =>
        typeof r === "string" && Object.hasOwn(ROLE_FROM_HUB, r) ? ROLE_FROM_HUB[r] : undefined,
      )
    : [];
  const heroes = Array.isArray(b.heroes) ? b.heroes : [];
  if (!memberId || !Number.isFinite(updatedAt)) return null;
  if (roles.length !== 2 || !roles[0] || !roles[1] || roles[0] === roles[1]) return null;
  if (b.operation === "roles") return { memberId, roles: [roles[0], roles[1]], updatedAt };
  if (b.operation !== undefined || !nickname || !gameId || !serverId) return null;
  if (heroes.length > 3 || heroes.some((h) => !text(h, 32))) return null;
  return {
    memberId,
    nickname,
    gameId,
    serverId,
    roles: [roles[0], roles[1]],
    heroes: heroes.map((h) => (h as string).trim()),
    updatedAt,
  };
}

type ProfilePayload = Record<string, unknown> & {
  updatedAt?: unknown;
  hubProfile?: { updatedAt?: unknown };
};

/**
 * Writeback state machine, one request at a time under a row lock:
 *   invalid  - version timestamp in the future beyond clock skew (400)
 *   outdated - incoming version <= stored Hub version: duplicate or late retry, no write (200)
 *   saved    - Hub snapshot stored; roles applied only when newer than the last local edit (200)
 * Identity (nickname, MLBB ID, server, WhatsApp) is never overwritten from Hub. Nickname, MLBB ID
 * and server changes go to the admin review queue instead, see proposeIdentityUpdate.
 */
export function decideProfileWriteback(current: ProfilePayload, incoming: HubProfile, now: number) {
  if (incoming.updatedAt > now + MAX_CLOCK_SKEW_MS) return { state: "invalid" as const };
  const storedHub = Number(current.hubProfile?.updatedAt ?? 0);
  if (incoming.updatedAt <= storedHub) return { state: "outdated" as const };
  const localEdit = Number(current.updatedAt ?? 0);
  const rolesApplied = incoming.updatedAt > localEdit;
  const { memberId: _memberId, ...snapshot } = incoming;
  const next = {
    ...current,
    ...(rolesApplied
      ? {
          mainRole: incoming.roles[0],
          secondaryRole: incoming.roles[1],
          updatedAt: incoming.updatedAt,
        }
      : {}),
    hubProfile: { ...(incoming.gameId ? {} : current.hubProfile), ...snapshot, receivedAt: now },
  };
  return { state: "saved" as const, rolesApplied, next };
}

/** The profile fields a Hub save may propose. Written in the same pairs as updateProfileImpl. */
const IDENTITY_FIELDS = [
  "ingameNickname",
  "ingameNicknameDisplay",
  "mobileLegendId",
  "mlbbId",
  "mlbbServer",
  "mlbbServerId",
] as const;
// Same limits as convex/profileValidation.ts, which this module cannot reach through a mutation.
const MLBB_ID = /^\d{4,16}$/;
const MLBB_SERVER = /^\d{1,6}$/;

export type UpdateRequest = Record<string, unknown> & {
  currentSnapshot: Record<string, unknown>;
  proposedChanges: Record<string, unknown>;
  changedFields: string[];
  status: "pending" | "approved" | "rejected";
};

const str = (value: unknown) => (typeof value === "string" ? value : null);

function identityChanges(
  current: Record<string, unknown>,
  incoming: HubProfile,
  nicknameTaken: boolean,
) {
  const next: Record<string, unknown> = {};
  const display = str(current.ingameNicknameDisplay) ?? str(current.ingameNickname);
  if (incoming.nickname && incoming.nickname !== display && !nicknameTaken) {
    next.ingameNickname = incoming.nickname.toLowerCase();
    next.ingameNicknameDisplay = incoming.nickname;
  }
  const { gameId, serverId } = incoming;
  const own = resolveMlbbIdentity({
    mlbbId: str(current.mlbbId),
    mlbbServerId: str(current.mlbbServerId),
    mobileLegendId: str(current.mobileLegendId),
    mlbbServer: str(current.mlbbServer),
  });
  if (
    gameId &&
    serverId &&
    MLBB_ID.test(gameId) &&
    MLBB_SERVER.test(serverId) &&
    (own.mlbbId !== gameId || own.mlbbServerId !== serverId)
  ) {
    next.mobileLegendId = next.mlbbId = gameId;
    next.mlbbServer = next.mlbbServerId = serverId;
  }
  return Object.fromEntries(Object.entries(next).filter(([k, v]) => current[k] !== v));
}

/**
 * Turns the identity part of a saved Hub version into a profileUpdateRequests row, so it waits in
 * the same admin review queue as an edit made in TeamSplitter. The profile itself is not touched.
 *   none      - nothing to review: roles-only save, newer local edit, same identity as the last Hub
 *               version (already queued, approved or rejected), or already equal to the profile
 *   pending   - request created, or merged into the member's open request
 *   withdrawn - Hub went back to the current values, so its fields leave the open request;
 *               a request left with no fields is closed
 */
export function proposeIdentityUpdate(
  current: ProfilePayload,
  incoming: HubProfile,
  open: UpdateRequest | null,
  nicknameTaken: boolean,
  now: number,
): { state: "none" } | { state: "pending" | "withdrawn"; request: UpdateRequest } {
  if (!incoming.gameId || incoming.updatedAt <= Number(current.updatedAt ?? 0))
    return { state: "none" };
  const last = current.hubProfile as Partial<HubProfile> | undefined;
  if (
    last &&
    last.nickname === incoming.nickname &&
    last.gameId === incoming.gameId &&
    last.serverId === incoming.serverId
  )
    return { state: "none" };

  const changes = identityChanges(current, incoming, nicknameTaken);
  const had = IDENTITY_FIELDS.some((k) => k in (open?.proposedChanges ?? {}));
  const changed = Object.keys(changes).length > 0;
  if (!changed && !had) return { state: "none" };

  const proposedChanges = { ...open?.proposedChanges };
  for (const k of IDENTITY_FIELDS) delete proposedChanges[k];
  Object.assign(proposedChanges, changes);
  const currentSnapshot = { ...open?.currentSnapshot };
  for (const k of IDENTITY_FIELDS) currentSnapshot[k] = current[k];
  const changedFields = Object.keys(proposedChanges);
  const request: UpdateRequest = {
    profileId: incoming.memberId,
    requestedByProfileId: incoming.memberId,
    createdAt: now,
    ...open,
    currentSnapshot,
    proposedChanges,
    changedFields,
    status: "pending",
    submittedAt: now,
    updatedAt: now,
    ...(changedFields.length
      ? {}
      : {
          status: "rejected" as const,
          reviewedAt: now,
          reviewedBy: "PLP HUB",
          rejectionReason: "Dibatalkan member lewat PLP HUB.",
        }),
  };
  return { state: changed ? "pending" : "withdrawn", request };
}
