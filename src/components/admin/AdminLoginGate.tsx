// Shared username/password gate for Admin routes.

import { useState } from "react";
import { loginAdminWithPassword, describeAdminAuthError } from "@/lib/admin-auth";

export function AdminLoginGate({
  pageTitle,
  onUnlock,
}: {
  pageTitle: string;
  onUnlock: () => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("Username & password wajib diisi.");
      return;
    }
    setSubmitting(true);
    try {
      await loginAdminWithPassword(username, password);
      onUnlock();
    } catch (err) {
      setError(describeAdminAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page-shell calm flex items-center justify-center">
      <form onSubmit={submit} className="soft-card mx-auto w-full max-w-[420px] p-7">
        <p className="eyebrow">Admin</p>
        <h1 className="hero-display-md mt-1">{pageTitle}</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Masuk menggunakan username dan password Admin.
        </p>

        <input
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            setError("");
          }}
          className="soft-input mt-4"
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
          placeholder="Password"
          autoComplete="current-password"
          disabled={submitting}
        />

        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
        <button type="submit" className="soft-button-primary mt-5 w-full" disabled={submitting}>
          {submitting ? "Memproses…" : "Masuk Dashboard"}
        </button>
      </form>
    </main>
  );
}
