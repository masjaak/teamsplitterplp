import type { ReactNode } from "react";
import type { MemberVerificationState } from "@/lib/member-status";

// Full-page member status screens render outside MobileShell (no nav). Extension
// of Pen "Authentication expired" K88uIj/RLUUB: brand header, rule, page
// introduction and one primary action.
function MemberStatusPage({ children }: { children: ReactNode }) {
  return (
    <div className="plp-m-scope plp-m-status-screen">
      <header className="plp-app-header">
        <div className="plp-app-header-inner">
          <a href="/home" className="plp-app-brand" aria-label="Pak Login Pak">
            <img src="/plp-logo.png" alt="" width={32} height={32} />
            <span>Pak Login Pak</span>
          </a>
        </div>
      </header>
      <main className="plp-m-page">{children}</main>
    </div>
  );
}

export function InternalNavigationErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <MemberStatusPage>
      <section className="plp-m-intro">
        <h1 className="plp-m-page-title">Halaman tujuan belum berhasil dibuka.</h1>
        <p className="plp-m-body-secondary">Coba buka lagi tanpa memuat ulang aplikasi.</p>
      </section>
      <button type="button" onClick={onRetry} className="plp-m-btn plp-m-status-action">
        Coba Lagi
      </button>
    </MemberStatusPage>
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
    <MemberStatusPage>
      <section className="plp-m-intro">
        <p className="plp-m-list-meta">Verifikasi Member</p>
        <h1 className="plp-m-page-title">{meta.title}</h1>
        <p className="plp-m-body-secondary">{meta.body}</p>
      </section>
      <a href={meta.href} className="plp-m-btn plp-m-status-action">
        {meta.cta}
      </a>
    </MemberStatusPage>
  );
}
