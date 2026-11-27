import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { selectPublicChampionShowcases } from "@/lib/homepage-slides";
import { HomeChampionShowcase } from "./HomeChampionShowcase";
import type { CommunitySettings } from "./homeTypes";

const DEFAULT_SOSMED = [
  {
    platform: "discord",
    username: "pakloginpak",
    url: "https://discord.gg/pakloginpak",
  },
  {
    platform: "instagram",
    username: "pakloginpak",
    url: "https://instagram.com/pakloginpak",
  },
  {
    platform: "threads",
    username: "pakloginpak",
    url: "https://www.threads.net/@pakloginpak",
  },
  {
    platform: "youtube",
    username: "pakloginpak",
    url: "https://youtube.com/@pakloginpak",
  },
  {
    platform: "tiktok",
    username: "pakloginpak",
    url: "https://tiktok.com/@pakloginpak",
  },
];

const SOSMED_LABEL: Record<string, string> = {
  discord: "Discord",
  instagram: "Instagram",
  threads: "Threads",
  youtube: "YouTube",
  tiktok: "TikTok",
};

function useCommunitySettings() {
  return useQuery(anyApi.community.getCommunitySettings, {}) as
    CommunitySettings | null | undefined;
}

export function HomeChampionSection() {
  const settings = useCommunitySettings();
  if (settings === undefined) {
    return (
      <section className="plp-m-carousel plp-m-carousel--raised plp-m-skeleton" aria-busy="true" />
    );
  }
  return (
    <HomeChampionShowcase
      slides={selectPublicChampionShowcases(settings?.championShowcases ?? [])}
      photoUrl={settings?.championPhotoUrl ?? null}
      storedTeamName={settings?.championTeamName?.trim() ?? ""}
      caption={settings?.championCaption?.trim() || null}
    />
  );
}

// Pen RG7aV "More community content": socials as one plain line, merch as secondary link.
export function HomeSocialLinks() {
  const settings = useCommunitySettings();
  const links = settings?.sosmedLinks?.length ? settings.sosmedLinks : DEFAULT_SOSMED;
  return (
    <section
      className="plp-m-section plp-m-section--tight"
      aria-busy={settings === undefined || undefined}
    >
      <h2 className="plp-m-subheading">Tetap terhubung</h2>
      <p className="plp-m-inline-links">
        {links.map((social, index) => (
          <span key={social.platform + social.url}>
            {index > 0 && <span aria-hidden> · </span>}
            <a href={social.url} target="_blank" rel="noopener noreferrer">
              {SOSMED_LABEL[social.platform] ?? social.platform}
            </a>
          </span>
        ))}
      </p>
      <Link to="/merch" className="plp-m-text-link">
        Buka official merch
      </Link>
    </section>
  );
}
