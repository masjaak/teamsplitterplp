import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ROLES,
  RANKS,
  STATUSES,
  insertPlayerToRoom,
  countValidPlayersByRoom,
  type Role,
  type Rank,
  type Status,
} from "@/lib/players";
import {
  getRoomByCode,
  type Room,
} from "@/lib/rooms";
import {
  formatRoomSchedule,
  getRoomEffectiveStatus,
} from "@/lib/roomTime";
import {
  readSubmissionLock,
  writeSubmissionLock,
  type SubmissionLock,
} from "@/lib/submissionLock";
import { extractErrorMessage } from "@/lib/errors";

export const Route = createFileRoute("/room/$roomCode")({
  head: () => ({
    meta: [
      { title: "Form Mabar — Pak Login Pak" },
      {
        name: "description",
        content: "Form pendaftaran mabar Pak Login Pak.",
      },
    ],
  }),
  component: RoomForm,
});

type FormState = {
  name: string;
  nickname: string;
  main_role: Role | "";
  secondary_role: Role | "";
  rank: Rank | "";
  status: Status | "";
};

const initial: FormState = {
  name: "",
  nickname: "",
  main_role: "",
  secondary_role: "",
  rank: "",
  status: "Ready",
};

const REFRESH_INTERVAL_MS = 30_000;

function RoomForm() {
  const { roomCode } = Route.useParams();
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<
    Partial<Record<keyof FormState, string>>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedLock, setSubmittedLock] = useState<SubmissionLock | null>(
    null,
  );
  const [room, setRoom] = useState<Room | null>(null);
  const [roomMissing, setRoomMissing] = useState(false);
  const [playerCount, setPlayerCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const isMountedRef = useRef(true);

  // Read the per-device lock on mount (and whenever the room code changes).
  // If a lock exists, the user has already submitted to this room from this
  // browser → we render the "submitted" state instead of the form.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const existing = readSubmissionLock(roomCode, window.localStorage);
    if (existing) setSubmittedLock(existing);
  }, [roomCode]);

  async function refresh() {
    try {
      const r = await getRoomByCode(roomCode);
      if (!isMountedRef.current) return;
      if (!r) {
        setRoomMissing(true);
        setRoom(null);
        setPlayerCount(0);
        return;
      }
      setRoomMissing(false);
      setRoom(r);
      const c = await countValidPlayersByRoom(roomCode);
      if (!isMountedRef.current) return;
      setPlayerCount(c);
      setNow(new Date());
    } catch (e) {
      console.error(e);
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    isMountedRef.current = true;
    refresh();
    const t = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => {
      isMountedRef.current = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  const state = room ? getRoomEffectiveStatus(room, playerCount, now) : null;
  const formOpen = state?.effectiveStatus === "Open";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formOpen || !room) return;
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = "Nama belum diisi.";
    if (!form.nickname.trim()) next.nickname = "Nickname ML belum diisi.";
    if (!form.main_role) next.main_role = "Pilih role utama dulu.";
    if (!form.rank) next.rank = "Pilih rank dulu.";
    if (!form.status) next.status = "Pilih status dulu.";
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }

    setSubmitting(true);
    try {
      // Re-check before insert to reduce race / stale-tab cases.
      const fresh = await getRoomByCode(roomCode);
      if (!fresh) {
        toast.error("Room mabar tidak ditemukan.");
        setSubmitting(false);
        return;
      }
      const cnt = await countValidPlayersByRoom(roomCode);
      const freshState = getRoomEffectiveStatus(fresh, cnt, new Date());
      if (freshState.effectiveStatus === "Closed") {
        setRoom(fresh);
        setPlayerCount(cnt);
        setNow(new Date());
        toast.error(freshState.message);
        setSubmitting(false);
        return;
      }
      await insertPlayerToRoom(roomCode, {
        name: form.name.trim(),
        nickname: form.nickname.trim(),
        main_role: form.main_role as Role,
        secondary_role: (form.secondary_role || null) as Role | null,
        rank: form.rank as Rank,
        status: form.status as Status,
      });
      const lock: SubmissionLock = {
        name: form.name.trim(),
        nickname: form.nickname.trim(),
        submittedAt: Date.now(),
      };
      if (typeof window !== "undefined") {
        writeSubmissionLock(roomCode, lock, window.localStorage);
      }
      setForm(initial);
      setSubmittedLock(lock);
      setRoom(fresh);
      setPlayerCount(cnt + 1);
    } catch (err) {
      const msg = extractErrorMessage(err, "Gagal kirim data.");
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        {loading ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Memuat room...
          </div>
        ) : roomMissing || !room ? (
          <div className="rounded-xl border border-border bg-card p-5 text-sm">
            Room mabar tidak ditemukan.
          </div>
        ) : (
          <>
            <header className="mb-6">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                ROOM {room.roomCode.toUpperCase()}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                {room.title}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Jadwal mabar:{" "}
                <span className="text-foreground font-medium">
                  {room.matchAt
                    ? formatRoomSchedule(room.matchAt, room.timezoneLabel)
                    : `${room.matchTime} WIB`}
                </span>
                .
                <br />
                Form tutup:{" "}
                <span className="text-foreground font-medium">
                  {room.registrationDeadlineAt
                    ? formatRoomSchedule(
                        room.registrationDeadlineAt,
                        room.timezoneLabel,
                      )
                    : `${room.registrationDeadline} WIB`}
                </span>
                .
              </p>
              {!loading && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Slot terisi: {playerCount} / {room.maxPlayers}
                </p>
              )}
            </header>

            {submittedLock ? (
              <div className="rounded-xl border border-border bg-card p-5 text-sm">
                <p className="font-medium text-foreground">
                  Data kamu sudah masuk list mabar.
                </p>
                <p className="mt-2 text-muted-foreground">
                  Nickname{" "}
                  <span className="text-foreground font-medium">
                    {submittedLock.nickname}
                  </span>{" "}
                  sudah tercatat untuk room ini. Tunggu admin split team dan
                  share hasilnya di grup WhatsApp.
                </p>
                <p className="mt-3 text-xs text-muted-foreground">
                  Kalau ada salah data, hubungi admin di grup WhatsApp.
                </p>
              </div>
            ) : !formOpen ? (
              <div className="rounded-xl border border-border bg-card p-5 text-sm">
                {state?.message}
              </div>
            ) : (
              <form
                onSubmit={onSubmit}
                className="rounded-xl border border-border bg-card p-5 space-y-4"
              >
                <Field label="Nama" error={errors.name}>
                  <input
                    type="text"
                    className="input"
                    value={form.name}
                    onChange={(e) => update("name", e.target.value)}
                    placeholder="Nama kamu"
                    autoComplete="off"
                  />
                </Field>

                <Field label="Nickname ML" error={errors.nickname}>
                  <input
                    type="text"
                    className="input"
                    value={form.nickname}
                    onChange={(e) => update("nickname", e.target.value)}
                    placeholder="Nickname in-game"
                    autoComplete="off"
                  />
                </Field>

                <Field label="Main Role" error={errors.main_role}>
                  <select
                    className="input"
                    value={form.main_role}
                    onChange={(e) => update("main_role", e.target.value as Role)}
                  >
                    <option value="">Pilih role utama</option>
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Secondary Role (opsional)">
                  <select
                    className="input"
                    value={form.secondary_role}
                    onChange={(e) =>
                      update("secondary_role", e.target.value as Role)
                    }
                  >
                    <option value="">Pilih role kedua</option>
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Rank" error={errors.rank}>
                  <select
                    className="input"
                    value={form.rank}
                    onChange={(e) => update("rank", e.target.value as Rank)}
                  >
                    <option value="">Pilih rank</option>
                    {RANKS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Status" error={errors.status}>
                  <select
                    className="input"
                    value={form.status}
                    onChange={(e) => update("status", e.target.value as Status)}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </Field>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? "Mengirim..." : "Masuk List Mabar"}
                </button>
              </form>
            )}

            <p className="mt-6 text-center text-xs text-muted-foreground">
              Pak Login Pak — komunitas mabar Mobile Legends.
            </p>
          </>
        )}
      </div>

      <style>{`
        .input {
          width: 100%;
          border: 1px solid var(--color-border);
          background: var(--color-card);
          color: var(--color-foreground);
          border-radius: 8px;
          padding: 10px 12px;
          font-size: 14px;
          outline: none;
        }
        .input:focus {
          border-color: var(--color-primary);
          box-shadow: 0 0 0 3px var(--color-secondary);
        }
      `}</style>
    </main>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-foreground">
        {label}
      </span>
      {children}
      {error && (
        <span className="mt-1 block text-xs text-destructive">{error}</span>
      )}
    </label>
  );
}
