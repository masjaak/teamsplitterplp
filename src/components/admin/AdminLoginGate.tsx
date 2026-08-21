// Shared username/password gate plus the public invitation registration path.

import { useState } from "react";
import {
  describeAdminAuthError,
  loginAdminWithPassword,
  registerAdminWithInvite,
} from "@/lib/admin-auth";

export function AdminLoginGate({
  pageTitle,
  onUnlock,
}: {
  pageTitle: string;
  onUnlock: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [inviteCode, setInviteCode] = useState("");
  const [username, setUsername] = useState("");
  const [label, setLabel] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!username.trim() || !password) {
      setError("Username & password wajib diisi.");
      return;
    }
    if (mode === "register") {
      if (!inviteCode.trim() || password.length < 8) {
        setError("PIN undangan dan password minimal 8 karakter wajib diisi.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Konfirmasi password tidak cocok.");
        return;
      }
    }
    setSubmitting(true);
    try {
      if (mode === "register") {
        await registerAdminWithInvite(inviteCode, username, label, password);
        setInviteCode("");
        setLabel("");
        setPassword("");
        setConfirmPassword("");
        setMode("login");
        setNotice("Akun Admin berhasil dibuat. Silakan login.");
      } else {
        await loginAdminWithPassword(username, password);
        onUnlock();
      }
    } catch (err) {
      setError(describeAdminAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const registering = mode === "register";
  return (
    <main className="page-shell calm flex items-center justify-center">
      <form onSubmit={submit} className="soft-card mx-auto w-full max-w-[420px] p-7">
        <p className="eyebrow">Admin</p>
        <h1 className="hero-display-md mt-1">{registering ? "Daftar Admin" : pageTitle}</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          {registering
            ? "Gunakan PIN Undangan Admin dari Superadmin."
            : "Masuk menggunakan username dan password Admin."}
        </p>

        {registering && (
          <input
            value={inviteCode}
            onChange={(e) => {
              setInviteCode(e.target.value.toUpperCase());
              setError("");
            }}
            className="soft-input mt-4"
            placeholder="PIN Undangan Admin"
            autoComplete="off"
            disabled={submitting}
          />
        )}
        <input
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            setError("");
          }}
          className={registering ? "soft-input mt-2" : "soft-input mt-4"}
          placeholder="Username"
          autoComplete="username"
          autoFocus={!registering}
          disabled={submitting}
        />
        {registering && (
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="soft-input mt-2"
            placeholder="Nama Tampilan"
            autoComplete="name"
            disabled={submitting}
          />
        )}
        <input
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError("");
          }}
          className="soft-input mt-2"
          placeholder="Password"
          autoComplete={registering ? "new-password" : "current-password"}
          disabled={submitting}
        />
        {registering && (
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="soft-input mt-2"
            placeholder="Konfirmasi Password"
            autoComplete="new-password"
            disabled={submitting}
          />
        )}

        {notice && <p className="mt-2 text-xs text-emerald-700">{notice}</p>}
        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
        <button type="submit" className="soft-button-primary mt-5 w-full" disabled={submitting}>
          {submitting ? "Memproses…" : registering ? "Daftar Admin" : "Masuk Dashboard"}
        </button>
        <button
          type="button"
          className="mt-3 w-full text-sm font-semibold text-[var(--ink-secondary)] underline-offset-4 hover:underline"
          onClick={() => {
            setMode(registering ? "login" : "register");
            setError("");
            setNotice("");
          }}
          disabled={submitting}
        >
          {registering ? "Kembali ke Login Admin" : "Daftar Admin"}
        </button>
      </form>
    </main>
  );
}
