// Shared login/register gate for admin sub-routes.
//
// PIN-only login was disabled (the master PIN is now exclusively a
// setup key for registering admin accounts). All admin pages —
// including sub-routes like /admin/bracket, /admin/teams,
// /admin/badges, /admin/distribution — funnel through this gate so
// the auth UX stays consistent.
//
// Sessions live in sessionStorage so opening a sub-route in the same
// tab after logging in via /admin Just Works™. First-time visitors
// see this form on whichever admin page they land on.

import { useState } from "react";
import { toast } from "sonner";
import {
  loginAdmin,
  loginAdminWithPassword,
  registerAdminAccount,
  describeAdminAuthError,
} from "@/lib/admin-auth";

type Mode = "login" | "pin" | "register";

export function AdminLoginGate({
  pageTitle,
  onUnlock,
}: {
  pageTitle: string;
  onUnlock: () => void;
}) {
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setError("");
    setPassword("");
    setPin("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (mode === "login") {
        if (!username.trim() || !password) {
          setError("Username & password wajib diisi.");
          return;
        }
        await loginAdminWithPassword(username, password);
        onUnlock();
      } else if (mode === "pin") {
        if (!pin.trim()) {
          setError("PIN master wajib diisi.");
          return;
        }
        await loginAdmin(pin, label.trim() || undefined);
        onUnlock();
      } else {
        if (!username.trim() || password.length < 8 || !pin.trim()) {
          setError("Lengkapi: username, password (min 8 karakter), PIN master.");
          return;
        }
        try {
          await registerAdminAccount(pin, username, password, label);
        } catch (err) {
          const msg = describeAdminAuthError(err);
          // Fall through to login if username already exists; users
          // landing on a sub-route may not realize they're already
          // registered.
          if (!/sudah dipakai/i.test(msg)) {
            setError(msg);
            return;
          }
        }
        await loginAdminWithPassword(username, password);
        toast.success(`Selamat datang, ${username}!`);
        onUnlock();
      }
    } catch (err) {
      setError(describeAdminAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const Tab = ({ m, children }: { m: Mode; children: React.ReactNode }) => (
    <button
      type="button"
      onClick={() => {
        setMode(m);
        reset();
      }}
      className={
        "flex-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors " +
        (mode === m
          ? "bg-[var(--surface-frame)] text-[var(--ink)]"
          : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
      }
    >
      {children}
    </button>
  );

  return (
    <main className="page-shell calm flex items-center justify-center">
      <form
        onSubmit={submit}
        className="soft-card mx-auto w-full max-w-[420px] p-7"
      >
        <p className="eyebrow">Admin</p>
        <h1 className="hero-display-md mt-1">{pageTitle}</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          {mode === "register"
            ? "Daftarkan akun admin baru (butuh PIN master)."
            : mode === "pin"
              ? "Masuk cepat pakai PIN master staging."
              : "Masuk pakai username & password."}
        </p>

        <div className="mt-4 inline-flex w-full rounded-full border border-[color:var(--line-strong)] bg-[var(--surface)] p-0.5">
          <Tab m="login">Login</Tab>
          <Tab m="pin">PIN</Tab>
          <Tab m="register">Daftar</Tab>
        </div>

        {mode === "pin" ? (
          <>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="soft-input mt-4"
              placeholder="Nama admin (opsional)"
              autoFocus
              disabled={submitting}
            />
            <input
              type="password"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setError("");
              }}
              className="soft-input mt-2"
              placeholder="PIN master"
              autoComplete="off"
              disabled={submitting}
            />
          </>
        ) : (
          <>
            <input
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError("");
              }}
              className="soft-input mt-2"
              placeholder="Username"
              autoComplete="username"
              autoFocus
              disabled={submitting}
            />
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError("");
              }}
              className="soft-input mt-2"
              placeholder={
                mode === "register" ? "Password baru (min 8)" : "Password"
              }
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              disabled={submitting}
            />
            {mode === "register" && (
              <>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="soft-input mt-2"
                  placeholder="Nama tampilan (opsional)"
                  disabled={submitting}
                />
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    setError("");
                  }}
                  className="soft-input mt-2"
                  placeholder="PIN master (untuk otorisasi)"
                  disabled={submitting}
                />
              </>
            )}
          </>
        )}

        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
        <button
          type="submit"
          className="soft-button-primary mt-5"
          disabled={submitting}
        >
          {submitting
            ? "Memproses…"
            : mode === "pin"
              ? "Masuk dengan PIN"
              : mode === "register"
              ? "Daftar & Masuk"
              : "Masuk Dashboard"}
        </button>
      </form>
    </main>
  );
}
