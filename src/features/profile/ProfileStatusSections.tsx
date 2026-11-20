import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useAuth } from "@clerk/tanstack-react-start";
import { useQuery as useTanstackQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { MessageCircle, ChevronRight } from "lucide-react";
import {
  getSupabaseMemberProfileUpdateEnvFromVite,
  isSupabaseDevProfileUpdatesEnabled,
  readMyPendingProfileUpdateFromSupabaseDev,
  subscribeToSupabaseDevProfileUpdate,
} from "@/lib/plp-supabase-member-profile-update";

type CommunitySettings = {
  adminWhatsappNumber: string | null;
};

export function MemberStatusNotice({
  status,
  reason,
  hasPendingProfileUpdate,
}: {
  status: string;
  reason?: string | null;
  hasPendingProfileUpdate?: boolean;
}) {
  const text =
    status === "verified_member" && hasPendingProfileUpdate
      ? "Perubahan profile lu sudah dikirim dan menunggu review admin."
      : status === "verified_member"
        ? "Member Disetujui. Status member Pak Login Pak sudah disetujui."
        : status === "needs_update"
          ? "Update data member dulu, pak. Kita butuh data terbaru buat verifikasi admin dan map penyebaran member."
          : status === "pending_review"
            ? "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka."
            : status === "needs_review"
              ? reason || "Admin butuh data tambahan. Edit data lalu submit ulang."
              : reason || "Data belum bisa diapprove. Hubungi admin PLP kalau merasa ini keliru.";
  const cls =
    status === "verified_member" && hasPendingProfileUpdate
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : status === "verified_member"
        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
        : status === "needs_update"
          ? "border-sky-200 bg-sky-50 text-sky-900"
          : status === "pending_review" || status === "needs_review"
            ? "border-amber-200 bg-amber-50 text-amber-800"
            : "border-rose-200 bg-rose-50 text-rose-800";
  return <p className={"mt-3 rounded-xl border px-3 py-2 text-xs font-medium " + cls}>{text}</p>;
}

export function PendingProfileUpdateStatusNotice({
  clerkUserId,
  profileId,
  status,
  reason,
  profileUpdateNotice,
}: {
  clerkUserId: string;
  profileId: string;
  status: string;
  reason?: string | null;
  profileUpdateNotice: boolean;
}) {
  const env = getSupabaseMemberProfileUpdateEnvFromVite();
  return isSupabaseDevProfileUpdatesEnabled(env) ? (
    <SupabasePendingProfileUpdateStatusNotice
      profileId={profileId}
      status={status}
      reason={reason}
      profileUpdateNotice={profileUpdateNotice}
    />
  ) : (
    <ConvexPendingProfileUpdateStatusNotice
      clerkUserId={clerkUserId}
      status={status}
      reason={reason}
      profileUpdateNotice={profileUpdateNotice}
    />
  );
}

function ConvexPendingProfileUpdateStatusNotice({
  clerkUserId,
  status,
  reason,
  profileUpdateNotice,
}: {
  clerkUserId: string;
  status: string;
  reason?: string | null;
  profileUpdateNotice: boolean;
}) {
  const pendingProfileUpdate = useQuery(
    anyApi.profiles.getMyPendingProfileUpdate,
    status === "verified_member" || profileUpdateNotice ? { clerkUserId } : "skip",
  ) as { status: "pending"; changedFields: string[]; submittedAt: number } | null | undefined;

  return (
    <MemberStatusNotice
      status={status}
      reason={reason}
      hasPendingProfileUpdate={profileUpdateNotice || pendingProfileUpdate?.status === "pending"}
    />
  );
}

function SupabasePendingProfileUpdateStatusNotice({
  profileId,
  status,
  reason,
  profileUpdateNotice,
}: {
  profileId: string;
  status: string;
  reason?: string | null;
  profileUpdateNotice: boolean;
}) {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const env = useMemo(() => getSupabaseMemberProfileUpdateEnvFromVite(), []);
  const queryKey = useMemo(
    () => ["plp", "supabase-dev", "pending-profile-update", profileId] as const,
    [profileId],
  );
  const enabled = status === "verified_member" || profileUpdateNotice;
  const pending = useTanstackQuery({
    queryKey,
    queryFn: () => readMyPendingProfileUpdateFromSupabaseDev(env, () => getToken()),
    enabled,
    retry: false,
    refetchInterval: enabled ? 15_000 : false,
  });

  useEffect(
    () =>
      enabled
        ? subscribeToSupabaseDevProfileUpdate(
            env,
            profileId,
            () => getToken(),
            () => {
              void queryClient.invalidateQueries({ queryKey });
            },
          )
        : undefined,
    [enabled, env, getToken, profileId, queryClient, queryKey],
  );

  return (
    <MemberStatusNotice
      status={status}
      reason={reason}
      hasPendingProfileUpdate={profileUpdateNotice || pending.data?.status === "pending"}
    />
  );
}
export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
      <span className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </span>
      <span className="min-w-0 break-words text-sm font-semibold text-[var(--ink)] sm:text-right">
        {value}
      </span>
    </div>
  );
}
export function ProfileAdminHelpCard() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    CommunitySettings | null | undefined;
  const adminWA = settings?.adminWhatsappNumber || "";

  return (
    <section className="soft-card mt-5 p-6 sm:p-7">
      <p className="eyebrow">Bantuan</p>
      <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Butuh admin, pak?</h2>
      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
        Hubungi admin kalau ada kendala akun, room, atau jadwal.
      </p>
      {adminWA ? (
        <a
          href={`https://wa.me/${adminWA.replace(/\D/g, "")}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 transition-colors hover:bg-[var(--surface)]"
        >
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700">
            <MessageCircle className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--ink)]">Lapor Admin</p>
            <p className="truncate text-xs text-[var(--ink-muted)]">
              Chat WhatsApp admin {adminWA}.
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
        </a>
      ) : (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 opacity-70">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--ink-muted)]">
            <MessageCircle className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--ink)]">Lapor Admin</p>
            <p className="text-xs text-[var(--ink-muted)]">Admin belum set nomor.</p>
          </div>
        </div>
      )}
    </section>
  );
}

export function ProfileAdminHelpCardFallback() {
  return (
    <section className="soft-card mt-5 p-6 sm:p-7">
      <p className="eyebrow">Bantuan</p>
      <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Butuh admin, pak?</h2>
      <p className="mt-2 text-xs text-[var(--ink-secondary)]">
        Kontak admin lagi gak kebaca. Refresh halaman atau cek lagi nanti.
      </p>
    </section>
  );
}
export function StatPill({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  value: string;
  tone: "amber" | "emerald" | "ink";
}) {
  const color = {
    amber: "text-amber-700",
    emerald: "text-emerald-700",
    ink: "text-[var(--ink)]",
  }[tone];
  return (
    <div className="profile-v2-stat min-w-0 text-center" data-profile-stat="true">
      <Icon className={"mx-auto mb-2 h-5 w-5 " + color} aria-hidden />
      <p className="min-w-0 truncate text-xs font-bold text-[var(--ink)]" title={value}>
        {value}
      </p>
      <p className="mt-0.5 text-[9px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
    </div>
  );
}
