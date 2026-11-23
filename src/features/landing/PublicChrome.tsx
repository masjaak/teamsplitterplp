import { Link } from "@tanstack/react-router";
import { PUBLIC_MARKETING_NAV_ITEMS } from "@/features/landing/publicNav";

export type PublicSocialLink = {
  platform: string;
  username: string;
  url: string;
};

type PublicNavProps = { active?: string; showJoinCta?: boolean };

export function PublicNav({ active = "Home", showJoinCta = true }: PublicNavProps) {
  const items = showJoinCta
    ? PUBLIC_MARKETING_NAV_ITEMS
    : ([
        { label: "Mabar", to: "/jadwal" },
        { label: "Cerita PLP", to: "/about" },
        { label: "Player Passport", to: "/profile" },
        { label: "Merch", to: "/merch" },
      ] as const);
  return (
    <header className="plp-public-nav" aria-label="Navigasi publik Pak Login Pak">
      <Link to="/" className="plp-public-brand" aria-label="Pak Login Pak, beranda">
        <img src="/plp-logo.png" alt="" />
        <span>Pak Login Pak</span>
      </Link>
      <nav className="plp-public-nav-links" aria-label="Navigasi utama">
        {items.map((item) => (
          <Link
            key={item.label}
            to={item.to}
            className={item.label === active ? "is-active" : undefined}
            aria-current={item.label === active ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {showJoinCta ? (
        <div className="plp-public-nav-actions">
          <Link to="/sign-up" className="plp-public-button plp-public-button-small">
            Gabung
          </Link>
        </div>
      ) : null}
      <details className="plp-public-mobile-menu">
        <summary aria-label="Buka menu publik">Menu</summary>
        <nav aria-label="Navigasi mobile">
          {items.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              aria-current={item.label === active ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
          {showJoinCta ? <Link to="/sign-up">Gabung komunitas</Link> : null}
        </nav>
      </details>
    </header>
  );
}

export function buildPublicSocialLinks(
  settingsLinks: Array<{ platform: string; username: string; url: string }>,
): PublicSocialLink[] {
  return ["Instagram", "TikTok", "YouTube", "Threads", "Discord"].map((platform) => {
    const configured = settingsLinks.find((item) =>
      item.platform.toLowerCase().includes(platform.toLowerCase()),
    );
    return {
      platform,
      username: configured?.username ?? "pakloginpak",
      url: configured?.url ?? fallbackSocialUrl(platform),
    };
  });
}

function fallbackSocialUrl(platform: string) {
  switch (platform) {
    case "TikTok":
      return "https://www.tiktok.com/@pakloginpak";
    case "YouTube":
      return "https://www.youtube.com/@pakloginpak";
    case "Threads":
      return "https://www.threads.net/@pakloginpak";
    case "Discord":
      return "https://discord.gg/pakloginpak";
    default:
      return "https://www.instagram.com/pakloginpak";
  }
}

export function PublicFooter({
  socialLinks = buildPublicSocialLinks([]),
  landing = false,
}: {
  socialLinks?: PublicSocialLink[];
  landing?: boolean;
}) {
  if (landing) {
    return (
      <footer className="plp-public-footer plp-public-footer--landing">
        <div className="plp-public-footer-simple">
          <small>PAK LOGIN PAK © 2026</small>
          <span>Urusan beres. Room siap.</span>
          <a href="#home">Kembali ke atas</a>
        </div>
        <details className="plp-public-footer-directory">
          <summary>Menu dan sosial</summary>
          <nav aria-label="Tautan PLP">
            {PUBLIC_MARKETING_NAV_ITEMS.map((item) => (
              <Link key={item.label} to={item.to}>{item.label}</Link>
            ))}
          </nav>
          <nav aria-label="Sosial PLP">
            {socialLinks.map((link) => (
              <a key={link.platform} href={link.url} target="_blank" rel="noopener noreferrer">
                {link.platform}
              </a>
            ))}
          </nav>
        </details>
      </footer>
    );
  }
  return (
    <footer className="plp-public-footer">
      <div className="plp-public-footer-top">
        <Link to="/" className="plp-public-footer-brand" aria-label="Pak Login Pak, beranda">
          <img src="/plp-logo.png" alt="Logo Pak Login Pak" />
          <span>@pakloginpak</span>
        </Link>
        <nav className="plp-public-footer-nav" aria-label="Tautan footer">
          {PUBLIC_MARKETING_NAV_ITEMS.slice(0, landing ? PUBLIC_MARKETING_NAV_ITEMS.length : 6).map(
            (item) => (
              <Link key={item.label} to={item.to}>
                {item.label}
              </Link>
            ),
          )}
        </nav>
        <nav className="plp-public-footer-social" aria-label="Sosial Pak Login Pak">
          {socialLinks.map((link) => (
            <a key={link.platform} href={link.url} target="_blank" rel="noopener noreferrer">
              {link.platform}
            </a>
          ))}
        </nav>
      </div>
      <div className="plp-public-footer-bottom">
        <strong>PAKLOGINPAK</strong>
        <span>© 2026 Pak Login Pak. All Rights Reserved.</span>
      </div>
    </footer>
  );
}
