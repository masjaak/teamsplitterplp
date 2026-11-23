import { ADMIN_CAPABILITIES } from "../../../src/lib/admin-capabilities.ts";
type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;
export type AdminRuntime = "development" | "production";
type AdminInfrastructureFailure = {
  event: "plp-admin-upstream-failure";
  correlationId: string;
  operation: string;
};
type AdminFailureLogger = (failure: AdminInfrastructureFailure) => void;
const DEV_SUPABASE_URL = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PROD_SUPABASE_URL = "https://suvtgnqkjbafvaqcnpes.supabase.co";

export function runtimeForSupabaseUrl(url: string | undefined): AdminRuntime {
  if (url === DEV_SUPABASE_URL) return "development";
  if (url === PROD_SUPABASE_URL) return "production";
  throw new Error("Unsupported PLP Supabase project binding.");
}

const productionEnabledOperations = new Set([
  "loginAdmin",
  "getCurrentAdmin",
  "getCurrentAdminAccess",
  "revokeAdminSession",
  "listMemberVerificationQueue",
  "manualApproveMember",
  "listPendingProfileUpdateRequests",
  "reviewProfileUpdateRequest",
  "dashboardSummary",
]);
const required: Record<string, string[]> = {
  loginAdmin: ["username", "password"],
  getCurrentAdmin: ["adminToken"],
  getCurrentAdminAccess: ["adminToken"],
  listMemberVerificationQueue: ["adminToken"],
  manualApproveMember: ["adminToken", "profileId", "expectedUpdatedAt", "reason"],
  revokeAdminSession: ["token"],
  createAdminInvite: ["adminToken", "permissions"],
  registerAdminWithInvite: ["inviteCode", "username", "password"],
  updateMyAdminProfile: ["adminToken", "username", "displayName"],
  changeMyAdminPassword: ["adminToken", "currentPassword", "newPassword"],
  listAdmins: ["adminToken"],
  listAdminAccess: ["adminToken"],
  listAdminInvites: ["adminToken"],
  deleteAdmin: ["adminToken", "id"],
  revokeAdminInvite: ["adminToken", "inviteId"],
  activateAdmin: ["adminToken", "accessId"],
  disableAdmin: ["adminToken", "accessId"],
  grantPermission: ["adminToken", "accessId", "capability"],
  revokePermission: ["adminToken", "accessId", "capability"],
  listPendingMemberClaims: ["adminToken"],
  listClaimedMemberRows: ["adminToken"],
  reviewMemberClaim: ["adminToken", "claimId", "decision"],
  listPendingProfileUpdateRequests: ["adminToken"],
  reviewProfileUpdateRequest: ["adminToken", "requestId", "decision"],
  dashboardSummary: ["adminToken"],
  getAdminAnalyticsStats: ["adminToken"],
  getMerchOrderingReadiness: ["adminToken"],
  setMerchOrderingMode: ["adminToken", "orderingMode"],
  listPublicReviews: ["adminToken"],
  pendingPublicReviewCount: ["adminToken"],
  setPublicReviewStatus: ["adminToken", "reviewId", "status"],
  setPublicReviewVisibility: ["adminToken", "reviewId", "isVisible"],
  setPublicReviewRoleLabel: ["adminToken", "reviewId", "roleLabel"],
  setPublicReviewerModerationStatus: ["adminToken", "reviewId", "moderationStatus"],
  getSettings: [],
  ensureDefaultSettings: [],
  saveSettings: ["adminToken", "id", "patch"],
  openRegistration: ["adminToken", "id"],
  closeRegistration: ["adminToken", "id"],
  setPortalStatus: ["adminToken", "id", "status"],
};
const optional: Record<string, string[]> = {
  createAdminInvite: ["expiresInDays"],
  registerAdminWithInvite: ["label"],
  setPortalStatus: ["message", "subtext"],
  reviewMemberClaim: ["adminNote"],
  listPendingProfileUpdateRequests: ["search", "limit", "cursor"],
  listMemberVerificationQueue: ["limit", "cursor"],
  reviewProfileUpdateRequest: ["reason"],
};
const memberDatabaseOperations = new Set([
  "listPendingMemberClaims",
  "listClaimedMemberRows",
  "reviewMemberClaim",
]);
const profileUpdateOperations = new Set([
  "listPendingProfileUpdateRequests",
  "reviewProfileUpdateRequest",
]);
const publicReviewOperations = new Set([
  "listPublicReviews",
  "pendingPublicReviewCount",
  "setPublicReviewStatus",
  "setPublicReviewVisibility",
  "setPublicReviewRoleLabel",
  "setPublicReviewerModerationStatus",
]);
const merchOrderingOperations = new Set([
  "getMerchOrderingReadiness",
  "setMerchOrderingMode",
]);
const settingsOperations = new Set([
  "getSettings",
  "ensureDefaultSettings",
  "saveSettings",
  "openRegistration",
  "closeRegistration",
  "setPortalStatus",
]);
const capabilities = new Set<string>(ADMIN_CAPABILITIES.map((item) => item.id));
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export class AdminRpcError extends Error {
  constructor(
    public data: { code?: string; message: string },
    public status: number,
  ) {
    super(data.message);
  }
}
async function hashText(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
function randomHex() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
const allowedProductionOrigins = new Set([
  "https://pakloginpak.web.id",
  "https://www.pakloginpak.web.id",
]);
const previewOrigin = /^https:\/\/teamsplitterplp-[a-z0-9]+-masjaaks-projects\.vercel\.app$/;

export async function passwordHash(password: string, salt: string, iterations: number) {
  if (!/^(?:[a-f0-9]{2})+$/i.test(salt) || salt.length > 128)
    throw new Error("Invalid credential salt.");
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const saltBytes = Uint8Array.from(salt.match(/.{2}/g)!, (pair) => Number.parseInt(pair, 16));
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes, iterations, hash: "SHA-256" },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function createAdminHandler(
  rpc: Rpc,
  runtime: AdminRuntime,
  logFailure: AdminFailureLogger = (failure) => console.error(JSON.stringify(failure)),
) {
  return async (request: Request): Promise<Response> => {
    const correlationId = crypto.randomUUID();
    const origin = request.headers.get("Origin");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      Vary: "Origin",
      "X-Correlation-ID": correlationId,
    };
    const reply = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers });
    const originAllowed =
      origin === null ||
      (runtime === "production"
        ? allowedProductionOrigins.has(origin)
        : previewOrigin.test(origin) || /^http:\/\/localhost:\d+$/.test(origin));
    if (!originAllowed) {
      return reply({ error: { message: "Origin denied." } }, 403);
    }
    if (origin) headers["Access-Control-Allow-Origin"] = origin;
    if (request.method === "OPTIONS") {
      headers["Access-Control-Allow-Headers"] = "content-type, apikey, authorization";
      headers["Access-Control-Allow-Methods"] = "POST";
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") return reply({ error: { message: "Method not allowed." } }, 405);
    let input: { operation: string; args: Record<string, unknown> };
    try {
      const reader = request.body?.getReader();
      if (!reader) throw new Error();
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 8192) {
          await reader.cancel();
          throw new Error();
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      const decoded: unknown = JSON.parse(new TextDecoder().decode(bytes));
      if (
        !isRecord(decoded) ||
        Object.keys(decoded).some((k) => k !== "operation" && k !== "args") ||
        typeof decoded.operation !== "string" ||
        !Object.hasOwn(required, decoded.operation) ||
        !isRecord(decoded.args)
      )
        throw new Error();
      input = { operation: decoded.operation, args: decoded.args };
      const { operation, args } = input;
      const keys = required[operation];
      if (
        keys.some((k) => !(k in args)) ||
        Object.keys(args).some((k) => !keys.includes(k) && !optional[operation]?.includes(k))
      )
        throw new Error();
      for (const [key, value] of Object.entries(args)) {
        if (key === "patch") {
          if (!isRecord(value)) throw new Error();
          for (const [field, content] of Object.entries(value)) {
            if (
              ![
                "registrationStatus",
                "maxPlayers",
                "registrationDeadline",
                "matchTime",
                "closedMessage",
              ].includes(field)
            )
              throw new Error();
            if (field === "maxPlayers") {
              if (typeof content !== "number" || !Number.isFinite(content) || content < 5)
                throw new Error();
            } else if (typeof content !== "string" || content.length > 4096) throw new Error();
            if (field === "registrationStatus" && !["Open", "Closed"].includes(content as string))
              throw new Error();
            if (field === "closedMessage") {
              if (!(content as string).trim()) throw new Error();
              value[field] = (content as string).trim();
            }
          }
        } else if (key === "permissions") {
          if (
            !Array.isArray(value) ||
            value.some(
              (p) => typeof p !== "string" || p === "admin_management" || !capabilities.has(p),
            )
          )
            throw new Error();
        } else if (key === "expiresInDays") {
          if (![1, 3, 7].includes(value as number)) throw new Error();
        } else if (key === "expectedUpdatedAt") {
          if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error();
        } else if (key === "limit") {
          if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 100)
            throw new Error();
        } else if (key === "search") {
          if (typeof value !== "string" || value.length > 100) throw new Error();
        } else if (key === "cursor") {
          if (typeof value !== "string" || !value || value.length > 200) throw new Error();
        } else if (key === "isVisible") {
          if (typeof value !== "boolean") throw new Error();
        } else if (
          typeof value !== "string" ||
          (!value && !["label", "message", "subtext"].includes(key)) ||
          value.length >
            (key.toLowerCase().includes("password")
              ? 1024
              : key === "adminNote"
                ? 500
                : key === "reason"
                  ? 500
                  : key === "subtext"
                    ? 240
                    : key === "message"
                      ? 120
                      : 128)
        )
          throw new Error();
      }
      if (
        typeof args.capability === "string" &&
        (args.capability === "admin_management" || !capabilities.has(args.capability))
      )
        throw new Error();
      if (
        (operation === "registerAdminWithInvite" && (args.password as string).length < 8) ||
        (operation === "changeMyAdminPassword" && (args.newPassword as string).length < 8)
      )
        throw new Error();
      if (
        operation === "reviewMemberClaim" &&
        (typeof args.decision !== "string" || !["approved", "rejected"].includes(args.decision))
      )
        throw new Error();
      if (
        operation === "reviewProfileUpdateRequest" &&
        (typeof args.decision !== "string" || !["approved", "rejected"].includes(args.decision))
      )
        throw new Error();
      if (
        operation === "setPublicReviewStatus" &&
        (typeof args.status !== "string" ||
          !["pending", "approved", "rejected", "security_flagged"].includes(args.status))
      )
        throw new Error();
      if (
        operation === "setPublicReviewRoleLabel" &&
        (typeof args.roleLabel !== "string" ||
          ![
            "MEMBER PLP",
            "ADMIN PLP",
            "ADMIN TURNAMEN",
            "ROAMER RUMAHAN",
            "JUNGLER SHIFT MALAM",
            "EXP LANE PULANG KERJA",
            "GOLD LANE CICILAN",
            "MIDLANER NGOPI",
            "HYPER SETELAH ANAK TIDUR",
            "TANKER KELUARGA",
            "MAGE WARUNG KOPI",
            "MARKSMAN WEEKEND",
            "SHOTCALLER SANTAI",
            "DRAFT PICK BAPAK",
            "PUSH RANK MALAM",
            "SPARRING REGULER",
            "KOMENTATOR WAR",
            "PENJAGA BASE",
            "ANTI TOXIC CLUB",
            "MABAR AFTER WORK",
            "Member PLP",
            "Captain Team",
            "Admin Turnamen",
            "Roamer Rumahan",
            "Jungler Pulang Kerja",
            "Admin PLP",
          ].includes(args.roleLabel))
      )
        throw new Error();
      if (
        operation === "setPublicReviewerModerationStatus" &&
        (typeof args.moderationStatus !== "string" ||
          !["normal", "security_review", "blocked"].includes(args.moderationStatus))
      )
        throw new Error();
      if (
        operation === "setMerchOrderingMode" &&
        (typeof args.orderingMode !== "string" ||
          !["disabled", "request_order"].includes(args.orderingMode))
      )
        throw new Error();
      if (
        publicReviewOperations.has(operation) &&
        typeof args.reviewId !== "undefined" &&
        (typeof args.reviewId !== "string" || !args.reviewId.trim() || args.reviewId.length > 128)
      )
        throw new Error();
      if (typeof args.username === "string") {
        args.username = args.username.trim().toLowerCase();
        if (!args.username) throw new Error();
      }
      if (operation === "setPortalStatus") {
        if (typeof args.status !== "string") throw new Error();
        args.status = args.status.trim().toLowerCase();
        if (!["open", "maintenance"].includes(args.status)) throw new Error();
        for (const field of ["message", "subtext"])
          if (typeof args[field] === "string") args[field] = args[field].trim();
      }
    } catch {
      return reply({ error: { message: "Invalid request." } }, 400);
    }
    try {
      const { operation, args } = input;
      // Production remains fail-closed; only audited core and profile-review operations are exposed.
      if (runtime === "production" && !productionEnabledOperations.has(operation)) {
        return reply({ error: { message: "Admin operation is not enabled yet." } }, 503);
      }
      if (operation === "manualApproveMember") {
        return reply({
          result: await rpc("plp_admin_manual_approve_member_v1", {
            p_admin_token: args.adminToken,
            p_profile_id: args.profileId,
            p_expected_updated_at: args.expectedUpdatedAt,
            p_reason: args.reason,
          }),
        });
      }
      if (operation === "listMemberVerificationQueue") {
        return reply({
          result: await rpc("plp_admin_member_review_queue_v1", {
            p_admin_token: args.adminToken,
            p_limit: args.limit ?? 25,
            p_cursor: args.cursor ?? null,
          }),
        });
      }
      if (memberDatabaseOperations.has(operation)) {
        return reply({
          result: await rpc("plp_member_claims_admin_v1", {
            p_admin_token: args.adminToken,
            p_operation: operation,
            p_args: args,
          }),
        });
      }
      if (profileUpdateOperations.has(operation)) {
        return reply({
          result: await rpc("plp_member_profile_updates_admin_v1", {
            p_admin_token: args.adminToken,
            p_operation: operation,
            p_args: args,
          }),
        });
      }
      if (merchOrderingOperations.has(operation)) {
        return reply({
          result: await rpc("plp_merch_ordering_admin_v1", {
            p_admin_token: args.adminToken,
            p_operation: operation,
            p_args: operation === "setMerchOrderingMode" ? { orderingMode: args.orderingMode } : {},
          }),
        });
      }
      if (publicReviewOperations.has(operation)) {
        return reply({
          result: await rpc("plp_public_reviews_admin_v1", {
            p_admin_token: args.adminToken,
            p_operation: operation,
            p_args: args,
          }),
        });
      }
      if (operation === "dashboardSummary") {
        return reply({
          result: await rpc("plp_admin_dashboard_summary_v1", {
            p_admin_token: args.adminToken,
          }),
        });
      }
      if (operation === "getAdminAnalyticsStats") {
        return reply({
          result: await rpc("plp_admin_analytics_stats_v1", {
            p_admin_token: args.adminToken,
          }),
        });
      }
      if (settingsOperations.has(operation))
        return reply({
          result: await rpc("plp_settings_v1", { p_operation: operation, p_args: args }),
        });
      const command = (name: string, params = args) =>
        rpc("plp_admin_command_v1", { p_operation: name, p_args: params });
      if (operation === "createAdminInvite") {
        const session = (await rpc("plp_admin_session_v1", { p_token: args.adminToken })) as {
          access?: { role?: string };
        } | null;
        if (session?.access?.role !== "superadmin")
          return reply(
            { error: { code: "ADMIN_RBAC_FORBIDDEN", message: "Akses admin ditolak." } },
            403,
          );
        const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        const chars = Array.from(
          crypto.getRandomValues(new Uint8Array(16)),
          (b) => alphabet[b % alphabet.length],
        ).join("");
        const code = `PLP-${chars.match(/.{4}/g)!.join("-")}`;
        const permissions = [...new Set(args.permissions)];
        const expiresAt = Date.now() + (args.expiresInDays ?? 7) * 86400000;
        await command("_createInvite", {
          adminToken: args.adminToken,
          permissions,
          expiresAt,
          codeHash: await hashText(code),
        });
        return reply({ result: { code, permissions, expiresAt } });
      }
      if (operation === "registerAdminWithInvite") {
        const salt = randomHex().slice(0, 32);
        const result = (await command("_registerInvite", {
          username: args.username,
          label: args.label ?? "",
          salt,
          iterations: 600000,
          passwordHash: await passwordHash(args.password, salt, 600000),
          codeHash: await hashText(args.inviteCode.trim().toUpperCase().replace(/\s+/g, "")),
        })) as { kind: string; username?: string };
        if (result.kind !== "created")
          return reply(
            {
              error: {
                message:
                  result.kind === "username_taken"
                    ? "Username sudah dipakai."
                    : "PIN undangan tidak valid atau sudah tidak berlaku.",
              },
            },
            400,
          );
        return reply({ result: { username: result.username } });
      }
      if (operation === "changeMyAdminPassword") {
        const current = (await command("_getPassword", { adminToken: args.adminToken })) as {
          salt: string;
          iterations: number;
        };
        const currentHash = await passwordHash(
          args.currentPassword,
          current.salt,
          current.iterations,
        );
        const salt = randomHex().slice(0, 32);
        const result = await command("_changePassword", {
          adminToken: args.adminToken,
          currentHash,
          salt,
          passwordHash: await passwordHash(args.newPassword, salt, 600000),
        });
        return reply({ result });
      }
      if (operation === "loginAdmin") {
        const attempt = (await rpc("plp_admin_login_begin_v1", { p_username: args.username })) as {
          kind: string;
          retryAfterMs?: number;
          iterations?: number;
          salt?: string;
          attemptId?: string;
        };
        if (attempt.kind === "rate_limited") {
          if (!Number.isFinite(attempt.retryAfterMs) || attempt.retryAfterMs! < 0) throw new Error();
          const minutes = Math.max(1, Math.ceil(attempt.retryAfterMs / 60000));
          return reply(
            {
              error: {
                message: `Terlalu banyak percobaan login. Coba lagi dalam ~${minutes} menit.`,
              },
            },
            429,
          );
        }
        if (
          attempt.kind !== "challenge" ||
          !Number.isInteger(attempt.iterations) ||
          attempt.iterations < 1 ||
          attempt.iterations > 1000000 ||
          typeof attempt.salt !== "string"
        )
          throw new Error();
        const candidate = await passwordHash(args.password, attempt.salt, attempt.iterations);
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
        const result = (await rpc("plp_admin_login_finish_v1", {
          p_attempt_id: attempt.attemptId,
          p_candidate: candidate,
          p_token: token,
        })) as { kind: string; expiresAt?: number; label?: string };
        if (result.kind !== "authenticated")
          return reply({ error: { message: "Username atau password salah." } }, 401);
        return reply({ result: { token, expiresAt: result.expiresAt, label: result.label } });
      }
      if (operation === "revokeAdminSession") {
        await rpc("plp_admin_logout_v1", { p_token: args.token });
        return reply({ result: null });
      }
      if (operation === "getCurrentAdmin" || operation === "getCurrentAdminAccess") {
        const session = (await rpc("plp_admin_session_v1", { p_token: args.adminToken })) as {
          admin?: unknown;
          access?: unknown;
        } | null;
        return reply({
          result: session?.[operation === "getCurrentAdmin" ? "admin" : "access"] ?? null,
        });
      }
      return reply({ result: await command(operation) });
    } catch (error) {
      if (error instanceof AdminRpcError) return reply({ error: error.data }, error.status);
      logFailure({
        event: "plp-admin-upstream-failure",
        correlationId,
        operation: input.operation,
      });
      return reply(
        { error: { message: "Layanan admin belum tersedia. Coba lagi.", correlationId } },
        503,
      );
    }
  };
}
