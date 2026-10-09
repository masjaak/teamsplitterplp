import type { MemberVerificationState } from "@/lib/member-status";

export function InternalNavigationErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
      <section className="soft-card w-full max-w-md p-6 text-center">
        <h1 className="text-lg font-semibold text-[var(--ink)]">
          Halaman tujuan belum berhasil dibuka.
        </h1>
        <button type="button" onClick={onRetry} className="soft-button-primary mt-5">
          Coba Lagi
        </button>
      </section>
    </main>
  );
}

export function MemberVerificationStateScreen({
  status,
  profile,
}: {
  status: MemberVerificationState;
  profile: {
    needsReviewReason?: string | null;
    rejectedReason?: string | null;
    bannedReason?: string | null;
  };
}) {
  const meta =
    status === "needs_update"
      ? {
          title: "Update Data Member",
          body: "Update data member dulu, pak. Kita butuh data terbaru buat verifikasi admin dan map penyebaran member.",
          cta: "Update Data Member",
          href: "/profile",
        }
      : status === "pending_review"
        ? {
            title: "Pending Review",
            body: "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka.",
            cta: "Lihat / edit data",
            href: "/profile",
          }
        : status === "needs_review"
          ? {
              title: "Perlu Dicek Lagi",
              body:
                profile.needsReviewReason ||
                "Admin butuh data tambahan sebelum akses member dibuka. Cek dan submit ulang data lu.",
              cta: "Lengkapi data",
              href: "/complete-profile",
            }
          : {
              title: status === "banned" ? "Akses Diblokir" : "Belum Bisa Diapprove",
              body:
                profile.bannedReason ||
                profile.rejectedReason ||
                "Data belum bisa diapprove. Hubungi admin PLP kalau merasa ini keliru.",
              cta: "Buka profil",
              href: "/profile",
            };

  return (
    <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
      <section className="soft-card w-full max-w-md p-6 text-center sm:p-7">
        <p className="eyebrow">Verifikasi Member</p>
        <h1 className="hero-display-md mt-1">{meta.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">{meta.body}</p>
        <a href={meta.href} className="soft-button-primary mt-5 inline-flex justify-center">
          {meta.cta}
        </a>
      </section>
    </main>
  );
}
