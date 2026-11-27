import { ArrowSquareOut, CheckCircle } from "@phosphor-icons/react/ssr";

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
    <section className="plp-m-profile-form" role="status">
      <div className="plp-m-feedback plp-m-feedback--success plp-m-onboarding-info">
        <CheckCircle size={20} aria-hidden />
        <div>
          <h2 className="plp-m-feedback-title">Pendaftaran berhasil dikirim.</h2>
          <p className="plp-m-body-secondary">
            Admin akan review data Bapak dulu. Pantau Inbox PLP untuk kabar berikutnya.
          </p>
        </div>
      </div>

      {channels.length > 0 ? (
        <div className="plp-m-section">
          <h3 className="plp-m-subheading">Sambil menunggu review Admin</h3>
          <p className="plp-m-body-secondary">
            Ikuti kanal resmi Pak Login Pak biar gak ketinggalan mabar, turnamen, dan pengumuman.
          </p>
          <ul className="plp-m-list">
            {channels.map((link) => {
              const meta = SOCIAL_CTA_META[link.platform];
              return (
                <li key={`${link.platform}-${link.url}`}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="plp-m-list-row plp-m-list-row--link plp-m-onboarding-social"
                  >
                    <span className="plp-m-subheading">{meta.action}</span>
                    <ArrowSquareOut size={20} aria-hidden />
                  </a>
                </li>
              );
            })}
          </ul>
          <p className="plp-m-field-hint">Opsional. Tidak memengaruhi hasil review membership.</p>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => void navigateAfterOnboarding(redirectTo)}
        className="plp-m-btn"
      >
        Masuk ke dashboard
      </button>
    </section>
  );
}
