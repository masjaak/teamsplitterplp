import { Component, useState } from "react";
import { logoutAdmin } from "@/lib/admin-auth";
import { isAdminSessionError } from "@/lib/admin-session-error";

// Admin-aware error boundary. If a child query/render throws:
//   - an admin-session rejection (`requireAdmin`) → show a clear
//     "login admin ulang" prompt (the real fix for a stale/expired or
//     cross-deployment admin token), and
//   - anything else → a section-specific contained fallback.
// One failing section degrades locally; the others keep rendering.
export class AdminAwareBoundary extends Component<
  { label: string; children: React.ReactNode },
  { error: unknown }
> {
  state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  componentDidCatch(error: unknown) {
    console.error(`[Database Member] ${this.props.label} failed`, error);
  }
  render() {
    if (this.state.error == null) return this.props.children;
    if (isAdminSessionError(this.state.error)) return <AdminSessionExpiredNotice />;
    return (
      <section className="soft-card p-5 text-sm text-[var(--ink-secondary)]">
        Data gagal dimuat. Cek console atau refresh.
      </section>
    );
  }
}

function AdminSessionExpiredNotice() {
  const [busy, setBusy] = useState(false);
  return (
    <section className="soft-card p-5">
      <p className="text-sm font-semibold text-[var(--ink)]">Sesi admin tidak valid, pak.</p>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Sesi admin lu kadaluarsa atau dari device/deploy lama. Login admin ulang ya, biar data
        kebaca lagi.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await logoutAdmin();
          } finally {
            if (typeof window !== "undefined") window.location.reload();
          }
        }}
        className="soft-button-primary mt-3 disabled:opacity-50"
      >
        {busy ? "Keluar…" : "Login admin ulang"}
      </button>
    </section>
  );
}
