import { supabase } from "@/integrations/supabase/client";

export const FORM_STATUSES = ["Open", "Closed"] as const;
export type FormStatus = (typeof FORM_STATUSES)[number];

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

export const DEFAULT_SETTINGS: Omit<MabarSettings, "id" | "created_at" | "updated_at"> = {
  session_title: "Mabar Pak Login Pak",
  mabar_time: "21.00 WIB",
  registration_deadline: "20.50 WIB",
  max_players: 50,
  form_status: "Open",
  admin_note: "Isi data sesuai role utama biar split team lebih rapi.",
  closed_message: DEFAULT_CLOSED_MESSAGE,
};

export async function fetchMabarSettings(): Promise<MabarSettings> {
  const { data, error } = await supabase
    .from("mabar_settings")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (data) {
    // Defensive: closed_message is NOT NULL with a default in the DB, but if a stale
    // schema cache returns it as null/undefined we fall back to the default copy.
    const row = data as Partial<MabarSettings> & { closed_message?: string | null };
    return {
      ...(row as MabarSettings),
      closed_message: row.closed_message?.trim() ? row.closed_message : DEFAULT_CLOSED_MESSAGE,
    };
  }
  // Auto-create default row if missing.
  const { data: inserted, error: insertErr } = await supabase
    .from("mabar_settings")
    .insert(DEFAULT_SETTINGS)
    .select("*")
    .single();
  if (insertErr) throw insertErr;
  return inserted as MabarSettings;
}

export async function updateMabarSettings(
  id: string,
  patch: Partial<Omit<MabarSettings, "id" | "created_at" | "updated_at">>,
) {
  const { error } = await supabase.from("mabar_settings").update(patch).eq("id", id);
  if (error) throw error;
}

export async function countValidPlayers(): Promise<number> {
  const { count, error } = await supabase
    .from("players")
    .select("id", { count: "exact", head: true })
    .eq("is_valid", true);
  if (error) throw error;
  return count ?? 0;
}

// ---------------------------------------------------------------------------
// Registration state
// ---------------------------------------------------------------------------
//
// The mabar_time and registration_deadline columns are free-text "HH.MM WIB"
// strings (e.g. "20.50 WIB"). We parse those into "today at that local time"
// and compare to the browser clock. Indonesia is the target audience so this
// stays accurate enough; any unparseable input is treated as "no schedule
// constraint" (we do not lock people out on bad input).

const TIME_RE = /(\d{1,2})[.:](\d{2})/;

/**
 * Parse a free-text time like "20.50 WIB" or "20:50" into today's Date.
 * Returns null if the input cannot be parsed.
 */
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
  /** Effective status after applying all auto-close rules. */
  effectiveStatus: FormStatus;
  /** Why we ended up in this state. */
  reason: RegistrationReason;
  /** Public-facing message to show when effectiveStatus is "Closed". */
  message: string;
  /** True if the manual form_status flag is "Closed". */
  isManualClosed: boolean;
  isFull: boolean;
  isDeadlinePassed: boolean;
  isMatchStarted: boolean;
};

const QUOTA_MESSAGE = "Slot mabar sudah penuh. Tunggu arahan admin di grup WhatsApp.";
const DEADLINE_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin split team dan share hasilnya di grup WhatsApp.";
const MATCH_STARTED_MESSAGE = "Mabar sudah dimulai. Tunggu sesi berikutnya ya.";

/**
 * Compute the effective registration state.
 *
 * Manual `Closed` always closes. Manual `Open` cannot override quota full,
 * deadline passed, or match time passed — those are checked first so the
 * displayed message is the most specific one for the user.
 */
export function computeRegistrationState(
  settings: Pick<
    MabarSettings,
    "form_status" | "max_players" | "registration_deadline" | "mabar_time" | "closed_message"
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

  // Order of specificity (most "final" first).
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
    const closedMessage = settings.closed_message?.trim() || DEFAULT_CLOSED_MESSAGE;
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
