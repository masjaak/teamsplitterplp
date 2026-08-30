import { Link } from "@tanstack/react-router";
import { PUBLIC_MARKETING_NAV_ITEMS } from "@/features/landing/publicNav";

export type PublicSocialLink = {
  platform: string;
  username: string;
  url: string;
};

type PublicNavProps = { active?: string };

export function PublicNav({ active = "Home" }: PublicNavProps) {
  return (
    <header className="plp-public-nav" aria-label="Navigasi publik Pak Login Pak">
      <Link to="/" className="plp-public-brand" aria-label="Pak Login Pak, beranda">
        <img src="/plp-logo.png" alt="" />
        <span>Pak Login Pak</span>
      </Link>
      <nav className="plp-public-nav-links" aria-label="Navigasi utama">
        {PUBLIC_MARKETING_NAV_ITEMS.map((item) => (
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
      <div className="plp-public-nav-actions">
        <Link to="/sign-in" className="plp-public-nav-login">
          Masuk
        </Link>
        <Link to="/sign-up" className="plp-public-button plp-public-button-small">
          Gabung
        </Link>
      </div>
      <details className="plp-public-mobile-menu">
        <summary aria-label="Buka menu publik">Menu</summary>
        <nav aria-label="Navigasi mobile">
          {PUBLIC_MARKETING_NAV_ITEMS.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              aria-current={item.label === active ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
          <Link to="/sign-in">Masuk</Link>
          <Link to="/sign-up">Gabung komunitas</Link>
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
}: {
  socialLinks?: PublicSocialLink[];
}) {
  return (
    <footer className="plp-public-footer">
      <div className="plp-public-footer-top">
        <Link to="/" className="plp-public-footer-brand" aria-label="Pak Login Pak, beranda">
          <img src="/plp-logo.png" alt="Logo Pak Login Pak" />
          <span>@pakloginpak</span>
        </Link>
        <nav className="plp-public-footer-nav" aria-label="Tautan footer">
          {PUBLIC_MARKETING_NAV_ITEMS.slice(0, 6).map((item) => (
            <Link key={item.label} to={item.to}>
              {item.label}
            </Link>
          ))}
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
