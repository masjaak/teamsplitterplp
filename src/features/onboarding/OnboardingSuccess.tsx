import { CheckCircle2, ExternalLink } from "lucide-react";

const SOCIAL_CTA_META: Record<string, { action: string }> = {
  youtube: { action: "Subscribe YouTube" },
  instagram: { action: "Follow Instagram" },
  threads: { action: "Follow Threads" },
  tiktok: { action: "Follow TikTok" },
};

export function OnboardingSuccess({
  socialLinks,
  redirectTo,
  navigateAfterOnboarding,
}: {
  socialLinks: Array<{ platform: string; username: string; url: string }>;
  redirectTo: string;
  navigateAfterOnboarding: (destination: string) => Promise<void>;
}) {
  const channels = socialLinks.filter((link) => SOCIAL_CTA_META[link.platform] && link.url);
  return (
    <section className="soft-card space-y-5 p-6 text-center sm:p-7" role="status">
      <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden="true" />
      <div>
        <h2 className="text-lg font-bold text-[var(--ink)]">Pendaftaran berhasil dikirim.</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Admin akan review data Bapak dulu. Pantau Inbox PLP untuk kabar berikutnya.
        </p>
      </div>

      {channels.length > 0 ? (
        <div className="border-t border-[var(--line)] pt-5 text-left">
          <p className="text-sm font-semibold text-[var(--ink)]">Sambil menunggu review Admin</p>
          <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Ikuti kanal resmi Pak Login Pak biar gak ketinggalan mabar, turnamen, dan pengumuman.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {channels.map((link) => {
              const meta = SOCIAL_CTA_META[link.platform];
              return (
                <a
                  key={`${link.platform}-${link.url}`}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-4 py-3 text-sm font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface)]"
                >
                  <span>{meta.action}</span>
                  <ExternalLink className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
                </a>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-[var(--ink-muted)]">
            Opsional. Tidak memengaruhi hasil review membership.
          </p>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => void navigateAfterOnboarding(redirectTo)}
        className="soft-button-primary w-full"
      >
        Masuk ke dashboard
      </button>
    </section>
  );
}
