import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  ROLES,
  RANKS,
  STATUSES,
  insertPlayer,
  nicknameExists,
  type Role,
  type Rank,
  type Status,
} from "@/lib/players";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pak Login Pak — List Mabar" },
      {
        name: "description",
        content: "Isi data mabar Mobile Legends Pak Login Pak. Admin akan split team jam 20.50 WIB.",
      },
    ],
  }),
  component: PublicForm,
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

function PublicForm() {
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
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
      if (await nicknameExists(form.nickname.trim())) {
        setErrors({ nickname: "Nickname ini sudah masuk list." });
        setSubmitting(false);
        return;
      }
      await insertPlayer({
        name: form.name.trim(),
        nickname: form.nickname.trim(),
        main_role: form.main_role as Role,
        secondary_role: (form.secondary_role || null) as Role | null,
        rank: form.rank as Rank,
        status: form.status as Status,
      });
      setForm(initial);
      setSuccess(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal kirim data.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">Pak Login Pak — List Mabar</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Isi data mabar malam ini. Admin akan split team jam 20.50 WIB.
          </p>
        </header>

        {success && (
          <div className="mb-4 rounded-lg border border-border bg-secondary p-4 text-sm text-secondary-foreground">
            Data kamu sudah masuk list mabar. Tunggu admin split team jam 20.50 WIB.
            <button
              type="button"
              className="ml-2 underline"
              onClick={() => setSuccess(false)}
            >
              Isi lagi
            </button>
          </div>
        )}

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
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </Field>

          <Field label="Secondary Role (opsional)">
            <select
              className="input"
              value={form.secondary_role}
              onChange={(e) => update("secondary_role", e.target.value as Role)}
            >
              <option value="">Pilih role kedua</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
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
                <option key={r} value={r}>{r}</option>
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
                <option key={s} value={s}>{s}</option>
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

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Pak Login Pak — komunitas mabar Mobile Legends.
        </p>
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
      <span className="mb-1.5 block text-sm font-medium text-foreground">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-destructive">{error}</span>}
    </label>
  );
}
