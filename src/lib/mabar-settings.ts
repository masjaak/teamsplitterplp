import { getConvexClient, getConvexHttpClient } from "./convex";
// `anyApi` is Convex's untyped function-reference proxy. Avoids depending
// on `convex/_generated/api` (which only exists after `npx convex dev`).
import { anyApi } from "convex/server";
import { AdminSessionExpiredError, adminMutation, getSupabaseAdminToken } from "./admin-auth";
import { callSupabaseDevPortalAdmin } from "./plp-supabase-admin";
import { useSupabaseDevPortalStatus, type SupabaseDevRoomsEnv } from "./plp-supabase-dev-config";
const api = anyApi;

export const FORM_STATUSES = ["Open", "Closed"] as const;
export type FormStatus = (typeof FORM_STATUSES)[number];

// Public-facing settings shape used across the app. The fields stay snake_case
// so the existing routes / UI / migration code don't have to change.
// `id` is the Convex document ID.
export type MabarSettings = {
  id: string;
  session_title: string;
  mabar_time: string;
  registration_deadline: string;
  max_players: number;
  form_status: FormStatus;
  admin_note: string;
  closed_message: string;
  created_at: string;
  updated_at: string;
};

export const DEFAULT_CLOSED_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

// `session_title` and `admin_note` aren't stored in Convex (per the new
// schema). We keep them as constant defaults so the existing UI strings
// don't have to change.
export const SESSION_TITLE_DEFAULT = "Mabar Pak Login Pak";
export const ADMIN_NOTE_DEFAULT =
  "Isi data sesuai role utama biar split team lebih rapi.";

export const DEFAULT_SETTINGS: Omit<
  MabarSettings,
  "id" | "created_at" | "updated_at"
> = {
  session_title: SESSION_TITLE_DEFAULT,
  mabar_time: "21.00 WIB",
  registration_deadline: "20.50 WIB",
  max_players: 50,
  form_status: "Open",
  admin_note: ADMIN_NOTE_DEFAULT,
  closed_message: DEFAULT_CLOSED_MESSAGE,
};

// ---------------------------------------------------------------------------
// Convex row → snake_case MabarSettings adapter
// ---------------------------------------------------------------------------

type ConvexSettingsRow = {
  _id: string;
  registrationStatus: string;
  maxPlayers: number;
  registrationDeadline: string;
  matchTime: string;
  closedMessage: string;
  createdAt: number;
  updatedAt: number;
};

function rowToSettings(row: ConvexSettingsRow): MabarSettings {
  return {
    id: row._id,
    session_title: SESSION_TITLE_DEFAULT,
    mabar_time: row.matchTime,
    registration_deadline: row.registrationDeadline,
    max_players: row.maxPlayers,
    form_status: (row.registrationStatus as FormStatus) ?? "Open",
    admin_note: ADMIN_NOTE_DEFAULT,
    closed_message: row.closedMessage?.trim()
      ? row.closedMessage
      : DEFAULT_CLOSED_MESSAGE,
    created_at: new Date(row.createdAt).toISOString(),
    updated_at: new Date(row.updatedAt).toISOString(),
  };
}

function client() {
  const c = getConvexClient();
  if (!c) {
    throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  }
  return c;
}

function httpClient() {
  const c = getConvexHttpClient();
  if (!c) {
    throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  }
  return c;
}

// ---------------------------------------------------------------------------
// Public API (same shape as before so routes keep working)
// ---------------------------------------------------------------------------

export async function fetchMabarSettings(): Promise<MabarSettings> {
  const c = client();
  let row = (await c.query(api.settings.getSettings, {})) as
    | ConvexSettingsRow
    | null;
  if (!row) {
    // Auto-create the default row on first call.
    await c.mutation(api.settings.ensureDefaultSettings, {});
    row = (await c.query(api.settings.getSettings, {})) as
      | ConvexSettingsRow
      | null;
    if (!row) throw new Error("Gagal init mabar settings.");
  }
  return rowToSettings(row);
}

export async function fetchMabarSettingsHttp(): Promise<MabarSettings> {
  const c = httpClient();
  let row = (await c.query(api.settings.getSettings, {})) as
    | ConvexSettingsRow
    | null;
  if (!row) {
    await c.mutation(api.settings.ensureDefaultSettings, {});
    row = (await c.query(api.settings.getSettings, {})) as
      | ConvexSettingsRow
      | null;
    if (!row) throw new Error("Gagal init mabar settings.");
  }
  return rowToSettings(row);
}

export async function updateMabarSettings(
  id: string,
  patch: Partial<Omit<MabarSettings, "id" | "created_at" | "updated_at">>,
): Promise<void> {
  // Map snake_case → camelCase. Fields not stored in Convex (session_title,
  // admin_note) are silently dropped.
  const next: Record<string, unknown> = {};
  if (patch.mabar_time !== undefined) next.matchTime = patch.mabar_time;
  if (patch.registration_deadline !== undefined)
    next.registrationDeadline = patch.registration_deadline;
  if (patch.max_players !== undefined) next.maxPlayers = patch.max_players;
  if (patch.form_status !== undefined)
    next.registrationStatus = patch.form_status;
  if (patch.closed_message !== undefined)
    next.closedMessage = patch.closed_message;

  if (Object.keys(next).length === 0) return;

  await adminMutation(api.settings.saveSettings, { id, patch: next });
}

export async function countValidPlayers(): Promise<number> {
  const n = (await client().query(api.players.getValidPlayerCount, {})) as
    | number
    | null;
  return n ?? 0;
}

// ---------------------------------------------------------------------------
// Portal maintenance toggle (Hybrid C scope).
// Pairs with `<PortalGate>` on public routes — when status flips to
// "maintenance", homepage + room registration show the bapak-bapak
// overlay. Bracket / map / team detail stay open.
// ---------------------------------------------------------------------------

export type PortalStatusInput = "open" | "maintenance";

function portalAdminEnv(): SupabaseDevRoomsEnv {
  return {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_PLP_SUPABASE_PORTAL_STATUS: import.meta.env.VITE_PLP_SUPABASE_PORTAL_STATUS as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
  };
}

export async function fetchSupabaseDevPortalSettings(): Promise<
  { _id: string; portalStatus?: string; portalMessage?: string; portalSubtext?: string } | null
> {
  const env = portalAdminEnv();
  const value = await callSupabaseDevPortalAdmin<Record<string, unknown> | null>(env, "getSettings", {});
  if (value === null) return null;
  if (!value || typeof value !== "object" || typeof value._id !== "string") {
    throw new Error("Supabase DEV admin settings response is invalid");
  }
  return {
    _id: value._id,
    ...(typeof value.portalStatus === "string" ? { portalStatus: value.portalStatus } : {}),
    ...(typeof value.portalMessage === "string" ? { portalMessage: value.portalMessage } : {}),
    ...(typeof value.portalSubtext === "string" ? { portalSubtext: value.portalSubtext } : {}),
  };
}

export async function setPortalStatus(input: {
  id: string;
  status: PortalStatusInput;
  message?: string;
  subtext?: string;
}): Promise<void> {
  const env = portalAdminEnv();
  if (useSupabaseDevPortalStatus(env)) {
    const adminToken = getSupabaseAdminToken();
    if (!adminToken) throw new AdminSessionExpiredError();
    await callSupabaseDevPortalAdmin(env, "setPortalStatus", {
      adminToken,
      id: input.id,
      status: input.status,
      message: input.message,
      subtext: input.subtext,
    });
    return;
  }
  await adminMutation(api.settings.setPortalStatus, {
    id: input.id,
    status: input.status,
    message: input.message,
    subtext: input.subtext,
  });
}

// ---------------------------------------------------------------------------
// Registration state helpers (unchanged)
// ---------------------------------------------------------------------------

const TIME_RE = /(\d{1,2})[.:](\d{2})/;

export function parseTodayTime(
  text: string | null | undefined,
  now: Date = new Date(),
): Date | null {
  if (!text) return null;
  const m = TIME_RE.exec(text);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const d = new Date(now);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

export type RegistrationReason =
  | "open"
  | "manual_closed"
  | "quota_full"
  | "deadline_passed"
  | "match_started";

export type RegistrationState = {
  effectiveStatus: FormStatus;
  reason: RegistrationReason;
  message: string;
  isManualClosed: boolean;
  isFull: boolean;
  isDeadlinePassed: boolean;
  isMatchStarted: boolean;
};

const QUOTA_MESSAGE =
  "Slot mabar sudah penuh. Tunggu arahan admin di grup WhatsApp.";
const DEADLINE_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin split team dan share hasilnya di grup WhatsApp.";
const MATCH_STARTED_MESSAGE = "Mabar sudah dimulai. Tunggu sesi berikutnya ya.";

export function computeRegistrationState(
  settings: Pick<
    MabarSettings,
    | "form_status"
    | "max_players"
    | "registration_deadline"
    | "mabar_time"
    | "closed_message"
  >,
  validPlayerCount: number,
  now: Date = new Date(),
): RegistrationState {
  const deadline = parseTodayTime(settings.registration_deadline, now);
  const matchTime = parseTodayTime(settings.mabar_time, now);

  const isFull = validPlayerCount >= settings.max_players;
  const isDeadlinePassed = !!deadline && now.getTime() >= deadline.getTime();
  const isMatchStarted = !!matchTime && now.getTime() >= matchTime.getTime();
  const isManualClosed = settings.form_status === "Closed";

  if (isMatchStarted) {
    return {
      effectiveStatus: "Closed",
      reason: "match_started",
      message: MATCH_STARTED_MESSAGE,
      isManualClosed,
      isFull,
      isDeadlinePassed,
      isMatchStarted,
    };
  }
  if (isDeadlinePassed) {
    return {
      effectiveStatus: "Closed",
      reason: "deadline_passed",
      message: DEADLINE_MESSAGE,
      isManualClosed,
      isFull,
      isDeadlinePassed,
      isMatchStarted,
    };
  }
  if (isFull) {
    return {
      effectiveStatus: "Closed",
      reason: "quota_full",
      message: QUOTA_MESSAGE,
      isManualClosed,
      isFull,
      isDeadlinePassed,
      isMatchStarted,
    };
  }
  if (isManualClosed) {
    const closedMessage =
      settings.closed_message?.trim() || DEFAULT_CLOSED_MESSAGE;
    return {
      effectiveStatus: "Closed",
      reason: "manual_closed",
      message: closedMessage,
      isManualClosed,
      isFull,
      isDeadlinePassed,
      isMatchStarted,
    };
  }
  return {
    effectiveStatus: "Open",
    reason: "open",
    message: "",
    isManualClosed,
    isFull,
    isDeadlinePassed,
    isMatchStarted,
  };
}
