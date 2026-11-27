import { useQuery } from "convex/react";
import { anyApi } from "convex/server";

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
  // Verified with nothing pending: the passport folio already shows "Member disetujui".
  if (status === "verified_member" && !hasPendingProfileUpdate) return null;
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
  // Pen feedback tones: success (YXS7Y), warning (pending), error (a6cRM), neutral (needs update).
  const tone =
    status === "verified_member" && hasPendingProfileUpdate
      ? "warning"
      : status === "verified_member"
        ? "success"
        : status === "needs_update"
          ? "neutral"
          : status === "pending_review" || status === "needs_review"
            ? "warning"
            : "error";
  return <p className={`plp-m-feedback plp-m-feedback--${tone} plp-m-feedback-title`}>{text}</p>;
}

export function PendingProfileUpdateStatusNotice({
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
// Pen label/value pair (e.g. Aoh2E): 13px secondary label above a 16/500 value.
export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="plp-m-field">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function ProfileAdminHelpCard() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    CommunitySettings | null | undefined;
  const adminWA = settings?.adminWhatsappNumber || "";

  if (!adminWA) {
    return (
      <button
        type="button"
        className="plp-m-btn plp-m-btn--fixed"
        disabled
        title="Admin belum set nomor."
      >
        Lapor admin
      </button>
    );
  }
  return (
    <a
      href={`https://wa.me/${adminWA.replace(/\D/g, "")}`}
      target="_blank"
      rel="noopener noreferrer"
      className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed"
      aria-label={`Lapor admin lewat WhatsApp ${adminWA}`}
    >
      Lapor admin
    </a>
  );
}

export function ProfileAdminHelpCardFallback() {
  return (
    <p className="plp-m-slide-meta">
      Kontak admin lagi gak kebaca. Refresh halaman atau cek lagi nanti.
    </p>
  );
}
