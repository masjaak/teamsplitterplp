import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  callRecoveryAdmin,
  recoveryConfig,
  type RecoveryEnv,
} from "@/lib/plp-supabase-admin-recovery";

/**
 * Isolated Supabase admin recovery route for protected staging and production.
 * No Convex import, subscription, or fallback. PLP admin RPC enforces member_review.
 */
export const Route = createFileRoute("/admin_/recovery")({
  head: () => ({ meta: [{ title: "Admin Recovery DEV - Pak Login Pak" }] }),
  component: AdminRecoveryPage,
});

const isProdRuntime = import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT === "production";
const STORAGE_KEY = isProdRuntime ? "plp:prod:admin-recovery-session:v1" : "plp:dev:admin-recovery-session:v1";
type Session = { token: string; expiresAt: number; label?: string };
type UpdateRequest = {
  requestId: string;
  profileId: string;
  profile?: { displayName?: string | null; plpUsername?: string | null };
  changedFields?: string[];
  currentSnapshot?: Record<string, unknown>;
  proposedChanges?: Record<string, unknown>;
  submittedAt?: number;
};
type UpdatesPage = {
  rows: UpdateRequest[];
  totalMatched: number;
  hasMore: boolean;
  nextCursor: string | null;
};
type PendingClaim = {
  _id: string;
  requesterName?: string | null;
  requesterEmailMasked?: string | null;
  matchReason?: string;
  requestedAt?: number;
};
type MemberReviewRow = {
  profileId: string;
  displayName: string;
  nickname: string;
  mainRole: string;
  currentRank: string;
  memberStatus: string;
  moderationStatus: string | null;
  updatedAt: number;
  requiresLiveSourceReconciliation: boolean;
  canManualApprove: boolean;
};
type MemberReviewPage = {
  rows: MemberReviewRow[];
  totalMatched: number;
  hasMore: boolean;
  nextCursor: string | null;
  readOnly: true;
  approvalEnabled: boolean;
  sourceSnapshotDate: string;
};
type AdminAccess = { status?: string; role?: string; permissions?: string[] };

const env = import.meta.env as RecoveryEnv;

function readSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const candidate = value as Partial<Session>;
    if (typeof candidate.token !== "string" || candidate.token.length < 32 ||
        typeof candidate.expiresAt !== "number" || candidate.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return { token: candidate.token, expiresAt: candidate.expiresAt,
      label: typeof candidate.label === "string" ? candidate.label : undefined };
  } catch {
    return null;
  }
}

function persistSession(session: Session | null) {
  if (typeof window === "undefined") return;
  try {
    if (session) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Session storage can be unavailable; subsequent calls still use in-memory state.
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Layanan admin tidak tersedia.";
}

function formatValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return "-";
  return JSON.stringify(value);
}

export function AdminRecoveryPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [updates, setUpdates] = useState<UpdatesPage | null>(null);
  const [claims, setClaims] = useState<PendingClaim[]>([]);
  const [memberQueue, setMemberQueue] = useState<MemberReviewPage | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [access, setAccess] = useState<AdminAccess | null>(null);

  let configured = true;
  try { recoveryConfig(env); } catch { configured = false; }

  useEffect(() => {
    if (configured) setSession(readSession());
  }, [configured]);

  async function refresh(token: string, cursor?: string) {
    const [verifiedAccess, page, pendingClaims, reviewQueue] = await Promise.all([
      callRecoveryAdmin<AdminAccess | null>(env, "getCurrentAdminAccess", { adminToken: token }),
      isProdRuntime ? Promise.resolve(null) : callRecoveryAdmin<UpdatesPage>(env, "listPendingProfileUpdateRequests", {
        adminToken: token, limit: 25, ...(cursor ? { cursor } : {}),
      }),
      isProdRuntime || cursor ? Promise.resolve(null) :
        callRecoveryAdmin<PendingClaim[]>(env, "listPendingMemberClaims", { adminToken: token }),
      cursor ? Promise.resolve(null) :
        callRecoveryAdmin<MemberReviewPage>(env, "listMemberVerificationQueue", {
          adminToken: token, limit: 25,
        }),
    ]);
    if (!verifiedAccess || verifiedAccess.status !== "active") {
      throw new Error("Admin belum memiliki akses aktif.");
    }
    setAccess(verifiedAccess);
    if (page) setUpdates(current => cursor && current
      ? { ...page, rows: [...current.rows, ...page.rows] } : page);
    if (pendingClaims) setClaims(pendingClaims);
    if (reviewQueue) setMemberQueue(reviewQueue);
  }

  useEffect(() => {
    if (!session || !configured) return;
    let active = true;
    setBusy("refresh");
    void refresh(session.token).catch(err => {
      if (active) setError(message(err));
    }).finally(() => {
      if (active) setBusy("");
    });
    return () => { active = false; };
  }, [session?.token, configured]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setError("");
    setBusy("login");
    try {
      const result = await callRecoveryAdmin<Session>(env, "loginAdmin", {
        username: username.trim(), password,
      });
      if (!result.token || result.token.length < 32 || result.expiresAt <= Date.now()) {
        throw new Error("Respons login tidak valid.");
      }
      persistSession(result);
      setSession(result);
      setPassword("");
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy("");
    }
  }

  async function review(operation: "reviewProfileUpdateRequest" | "reviewMemberClaim",
                        id: string, decision: "approved" | "rejected") {
    if (!session || !window.confirm(
      decision === "approved" ? "Setujui permintaan member ini?" : "Tolak permintaan member ini?"
    )) return;
    setError("");
    setBusy(id);
    try {
      const args = operation === "reviewProfileUpdateRequest"
        ? { adminToken: session.token, requestId: id, decision }
        : { adminToken: session.token, claimId: id, decision };
      await callRecoveryAdmin(env, operation, args);
      await refresh(session.token);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy("");
    }
  }

  async function manualApprove(row: MemberReviewRow) {
    if (!session || !row.canManualApprove || !memberQueue?.approvalEnabled) return;
    const answer = window.prompt(
      "Alasan manual approve wajib diisi (maksimal 500 karakter). Pastikan data member sudah diperiksa."
    );
    if (answer === null) return;
    const reason = answer.trim();
    if (reason.length < 1 || reason.length > 500) {
      setError("Alasan wajib diisi, maksimal 500 karakter.");
      return;
    }
    if (!window.confirm("Setujui manual member ini? Keputusan akan dicatat sebagai audit dan mengubah status jadi verified_member.")) return;
    setBusy(row.profileId);
    setError("");
    try {
      await callRecoveryAdmin(env, "manualApproveMember", {
        adminToken: session.token, profileId: row.profileId,
        expectedUpdatedAt: row.updatedAt, reason,
      });
      await refresh(session.token);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy("");
    }
  }

  async function logout() {
    const token = session?.token;
    persistSession(null);
    setSession(null);
    setAccess(null);
    setUpdates(null);
    setClaims([]);
    setMemberQueue(null);
    if (token) {
      try { await callRecoveryAdmin(env, "revokeAdminSession", { token }); }
      catch { /* Local session is always cleared. */ }
    }
  }

  if (!configured) return (
    <main className="page-shell calm mx-auto max-w-3xl px-5 py-12">
      <h1 className="hero-display-md">Admin Recovery</h1>
      <p className="mt-4">Konfigurasi Supabase admin untuk environment ini tidak cocok atau belum tersedia.</p>
    </main>
  );

  return (
    <main className="page-shell calm mx-auto max-w-5xl px-5 py-10">
      <header className="mb-6">
        <p className="eyebrow">{isProdRuntime ? "Pak Login Pak / Production" : "Pak Login Pak / Staging"}</p>
        <h1 className="hero-display-md">Admin Recovery</h1>
        <p className="mt-2 text-sm">{isProdRuntime ? "Dashboard operasional Supabase PROD tanpa Convex." : "Pengujian Supabase DEV, tidak mengubah data production."}</p>
      </header>
      {error && <p role="alert" className="soft-card mb-5 p-4 text-sm text-destructive">{error}</p>}

      {!session ? (
        <form onSubmit={login} className="soft-card max-w-md p-5">
          <h2 className="text-lg font-semibold">Masuk sebagai admin</h2>
          <label className="mt-4 block text-sm">Username
            <input className="soft-input mt-1 w-full" autoComplete="username" value={username}
              onChange={e => setUsername(e.target.value)} required />
          </label>
          <label className="mt-3 block text-sm">Password
            <input className="soft-input mt-1 w-full" autoComplete="current-password" type="password"
              value={password} onChange={e => setPassword(e.target.value)} required />
          </label>
          <button className="soft-button-primary mt-4" type="submit" disabled={busy !== ""}>
            {busy === "login" ? "Memeriksa…" : "Masuk"}
          </button>
        </form>
      ) : (
        <section>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">Akses: {access?.role ?? "memeriksa"} / {access?.status ?? "-"}</p>
            <div className="flex gap-2">
              <button className="soft-button-secondary" type="button" disabled={busy !== ""}
                onClick={() => { setError(""); setBusy("refresh");
                  void refresh(session.token).catch(e => setError(message(e))).finally(() => setBusy("")); }}>
                Muat ulang
              </button>
              <button className="soft-button-secondary" type="button" onClick={() => void logout()}>
                Logout
              </button>
            </div>
          </div>
          <section className="soft-card mb-6 p-5">
            <h2 className="text-lg font-semibold">Member Verification Queue</h2>
            <p className="mt-1 text-sm">{memberQueue?.totalMatched ?? 0} profil needs_review atau pending_review.</p>
            <p className="mt-2 text-sm text-destructive">
              Data hasil migrasi snapshot {memberQueue?.sourceSnapshotDate ?? "17 November 2026"}.
              Manual approve hanya untuk profil yang memenuhi syarat, setelah admin memeriksa data dan menulis alasan.
            </p>
            <div className="mt-4 grid gap-3">
              {(memberQueue?.rows ?? []).map(row => (
                <article key={row.profileId} className="rounded-xl border border-[var(--line)] p-4">
                  <h3 className="font-semibold">{row.displayName || row.nickname}</h3>
                  <p className="mt-1 text-sm">{row.nickname} · {row.currentRank} · {row.mainRole}</p>
                  <p className="text-sm">Status: {row.memberStatus}</p>
                  {row.moderationStatus === "blocked" || row.moderationStatus === "security_review" ? (
                    <p className="mt-1 text-sm text-destructive">Moderation hold: {row.moderationStatus}</p>
                  ) : null}
                  <p className="mt-1 text-xs">Terakhir di snapshot: {new Date(row.updatedAt).toLocaleString("id-ID")}</p>
                  {memberQueue?.approvalEnabled && row.canManualApprove ? (
                    <button type="button" className="soft-button-primary mt-3"
                      disabled={busy !== "" || !session}
                      onClick={() => void manualApprove(row)}>
                      Manual approve
                    </button>
                  ) : <p className="mt-2 text-xs">Belum memenuhi syarat approve manual. Lengkapi dan verifikasi data member dulu.</p>}
                </article>
              ))}
            </div>
            {memberQueue?.hasMore && memberQueue.nextCursor && (
              <button className="soft-button-secondary mt-4" type="button" disabled={busy !== ""}
                onClick={() => {
                  if (!memberQueue.nextCursor) return;
                  const cursor = memberQueue.nextCursor;
                  setBusy("more-review");
                  void callRecoveryAdmin<MemberReviewPage>(env, "listMemberVerificationQueue", {
                    adminToken: session.token, limit: 25, cursor,
                  }).then(next => setMemberQueue(current => current
                    ? { ...next, rows: [...current.rows, ...next.rows] } : next))
                    .catch(err => setError(message(err)))
                    .finally(() => setBusy(""));
                }}>Muat member berikutnya</button>
            )}
          </section>
          {!isProdRuntime && (<>
          <section className="soft-card mb-6 p-5">
            <h2 className="text-lg font-semibold">Profile updates yang menunggu review</h2>
            <p className="mt-1 text-sm">{updates?.totalMatched ?? 0} permintaan.
              Perubahan hanya diterapkan setelah admin menyetujui.</p>
            <div className="mt-4 grid gap-3">
              {(updates?.rows ?? []).map(row => (
                <article key={row.requestId} className="rounded-xl border border-[var(--line)] p-4">
                  <h3 className="font-semibold">{row.profile?.displayName || row.profile?.plpUsername || "Member"}</h3>
                  <p className="text-xs">Permintaan: {row.requestId}</p>
                  <p className="mt-2 text-sm">Field: {(row.changedFields ?? []).join(", ") || "-"}</p>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm">Periksa data sebelum approve</summary>
                    <div className="mt-2 grid gap-2 text-sm">
                      {(row.changedFields ?? []).map(field => (
                        <div key={field} className="rounded-lg bg-[var(--surface-frame)] p-3">
                          <strong>{field}</strong>
                          <p>Sebelum: {formatValue(row.currentSnapshot?.[field])}</p>
                          <p>Sesudah: {formatValue(row.proposedChanges?.[field])}</p>
                        </div>
                      ))}
                    </div>
                  </details>
                  <div className="mt-3 flex gap-2">
                    <button className="soft-button-primary" type="button" disabled={busy !== ""}
                      onClick={() => void review("reviewProfileUpdateRequest", row.requestId, "approved")}>Approve</button>
                    <button className="soft-button-secondary" type="button" disabled={busy !== ""}
                      onClick={() => void review("reviewProfileUpdateRequest", row.requestId, "rejected")}>Reject</button>
                  </div>
                </article>
              ))}
            </div>
            {updates?.hasMore && updates.nextCursor && (
              <button className="soft-button-secondary mt-4" type="button" disabled={busy !== ""}
                onClick={() => { setBusy("next");
                  void refresh(session.token, updates.nextCursor!).catch(e => setError(message(e)))
                    .finally(() => setBusy("")); }}>Muat permintaan berikutnya</button>
            )}
          </section>
          <section className="soft-card p-5">
            <h2 className="text-lg font-semibold">Member claims</h2>
            <p className="mt-1 text-sm">{claims.length} permintaan dalam halaman pertama.</p>
            <div className="mt-4 grid gap-3">
              {claims.map(claim => (
                <article key={claim._id} className="rounded-xl border border-[var(--line)] p-4">
                  <h3 className="font-semibold">{claim.requesterName || "Member"}</h3>
                  <p className="text-sm">{claim.requesterEmailMasked || "-"}</p>
                  <p className="text-sm">Alasan pencocokan: {claim.matchReason || "-"}</p>
                  <div className="mt-3 flex gap-2">
                    <button className="soft-button-primary" type="button" disabled={busy !== ""}
                      onClick={() => void review("reviewMemberClaim", claim._id, "approved")}>Approve claim</button>
                    <button className="soft-button-secondary" type="button" disabled={busy !== ""}
                      onClick={() => void review("reviewMemberClaim", claim._id, "rejected")}>Reject claim</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
          </>)}
        </section>
      )}
    </main>
  );
}
