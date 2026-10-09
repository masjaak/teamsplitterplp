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

const SOSMED_META: Record<string, { label: string; bg: string; ring: string; iconColor: string }> =
  {
    discord: {
      label: "Discord",
      bg: "bg-[#5865F2]/10",
      ring: "ring-[#5865F2]/30",
      iconColor: "text-[#5865F2]",
    },
    instagram: {
      label: "Instagram",
      bg: "bg-[#E1306C]/10",
      ring: "ring-[#E1306C]/30",
      iconColor: "text-[#E1306C]",
    },
    threads: {
      label: "Threads",
      bg: "bg-[var(--ink)]/8",
      ring: "ring-[var(--ink)]/20",
      iconColor: "text-[var(--ink)]",
    },
    youtube: {
      label: "YouTube",
      bg: "bg-[#FF0000]/10",
      ring: "ring-[#FF0000]/30",
      iconColor: "text-[#FF0000]",
    },
    tiktok: {
      label: "TikTok",
      bg: "bg-[var(--ink)]/8",
      ring: "ring-[var(--ink)]/20",
      iconColor: "text-[var(--ink)]",
    },
  };

export function HomeSupportingSections() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  if (settings === undefined)
    return <div className="h-24 animate-pulse rounded-2xl bg-[var(--surface-frame)]" />;
  const sosmedLinks = settings?.sosmedLinks?.length ? settings.sosmedLinks : DEFAULT_SOSMED;
  const championShowcases = selectPublicChampionShowcases(settings?.championShowcases ?? []);
  const champPhoto = settings?.championPhotoUrl ?? null;
  const storedChampionTeam = settings?.championTeamName?.trim() ?? "";
  const champTeam = storedChampionTeam || "Juara Komunitas";
  const champCaption = settings?.championCaption?.trim() || null;
  return (
    <>
      <section>
        <div className="mb-3 flex items-center justify-between px-1">
          <div>
            <p className="eyebrow">Komunitas PLP</p>
            <h2 className="text-base font-bold text-[var(--ink)]">Channel bapak-bapak</h2>
          </div>
          <span className="text-[11px] text-[var(--ink-muted)]">@pakloginpak</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {sosmedLinks.map((social) => {
            const meta = SOSMED_META[social.platform] ?? SOSMED_META.threads;
            return (
              <a
                key={social.platform + social.url}
                href={social.url}
                target="_blank"
                rel="noopener noreferrer"
                className={
                  "flex min-h-20 items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 ring-1 ring-transparent transition-colors hover:bg-[var(--surface-frame)] hover:" +
                  meta.ring
                }
              >
                <div
                  className={
                    "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg " + meta.bg
                  }
                >
                  <SosmedIcon platform={social.platform} className={"h-5 w-5 " + meta.iconColor} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--ink-muted)]">{meta.label}</p>
                  <p className="truncate text-sm font-bold text-[var(--ink)]">@{social.username}</p>
                </div>
              </a>
            );
          })}
        </div>
      </section>
      <HomeChampionShowcase
        slides={championShowcases}
        photoUrl={champPhoto}
        storedTeamName={storedChampionTeam}
        caption={champCaption}
      />
    </>
  );
}

function SosmedIcon({ platform, className }: { platform: string; className?: string }) {
  // Inline SVG glyphs — keeps brand colours + avoids extra icon-pack
  // dependencies. Each is a 24x24 viewbox.
  switch (platform) {
    case "discord":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M19.27 5.33A19.51 19.51 0 0 0 14.5 4l-.21.42a17 17 0 0 0-4.58 0L9.5 4a19.51 19.51 0 0 0-4.77 1.33A20.25 20.25 0 0 0 1.5 14a19.81 19.81 0 0 0 6.05 3.06l.96-1.32a13.4 13.4 0 0 1-2.07-.99l.51-.4a13.7 13.7 0 0 0 11.1 0l.51.4a13.4 13.4 0 0 1-2.07.99l.96 1.32A19.81 19.81 0 0 0 22.5 14a20.25 20.25 0 0 0-3.23-8.67ZM9 13.4a1.7 1.7 0 0 1-1.6-1.78 1.7 1.7 0 0 1 1.6-1.78 1.7 1.7 0 0 1 1.6 1.78A1.7 1.7 0 0 1 9 13.4Zm6 0a1.7 1.7 0 0 1-1.6-1.78 1.7 1.7 0 0 1 1.6-1.78 1.7 1.7 0 0 1 1.6 1.78 1.7 1.7 0 0 1-1.6 1.78Z" />
        </svg>
      );
    case "instagram":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M12 2.16c3.2 0 3.58 0 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.07 1.27.07 1.65.07 4.85s0 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.07-1.65.07-4.85.07s-3.58 0-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23C2.16 15.58 2.16 15.2 2.16 12s0-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.16 8.8 2.16 12 2.16Zm0 1.62c-3.13 0-3.5 0-4.74.07-1.07.05-1.65.23-2.04.38-.51.2-.88.44-1.27.83-.39.39-.63.76-.83 1.27-.15.39-.33.97-.38 2.04-.06 1.24-.07 1.61-.07 4.74s0 3.5.07 4.74c.05 1.07.23 1.65.38 2.04.2.51.44.88.83 1.27.39.39.76.63 1.27.83.39.15.97.33 2.04.38 1.24.06 1.61.07 4.74.07s3.5 0 4.74-.07c1.07-.05 1.65-.23 2.04-.38.51-.2.88-.44 1.27-.83.39-.39.63-.76.83-1.27.15-.39.33-.97.38-2.04.06-1.24.07-1.61.07-4.74s0-3.5-.07-4.74c-.05-1.07-.23-1.65-.38-2.04a3.4 3.4 0 0 0-.83-1.27 3.4 3.4 0 0 0-1.27-.83c-.39-.15-.97-.33-2.04-.38-1.24-.06-1.61-.07-4.74-.07Zm0 2.76a5.46 5.46 0 1 1 0 10.92 5.46 5.46 0 0 1 0-10.92Zm0 9.01a3.55 3.55 0 1 0 0-7.1 3.55 3.55 0 0 0 0 7.1Zm5.65-9.23a1.27 1.27 0 1 1-2.55 0 1.27 1.27 0 0 1 2.55 0Z" />
        </svg>
      );
    case "youtube":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.2 3.6Z" />
        </svg>
      );
    case "tiktok":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M21 8.34a8.6 8.6 0 0 1-5.02-1.61V15.4a6.6 6.6 0 1 1-5.7-6.55v3.07a3.55 3.55 0 1 0 2.59 3.42V2.5h3.11a5.49 5.49 0 0 0 5.02 4.94Z" />
        </svg>
      );
    case "threads":
    default:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M17.4 11.3c-.07-.04-.15-.07-.22-.1-.13-2.36-1.42-3.7-3.6-3.72h-.04c-1.3 0-2.39.55-3.06 1.56l1.2.82c.5-.75 1.27-.91 1.86-.91h.02c.75.01 1.31.23 1.66.65.27.32.45.78.55 1.36-.74-.13-1.54-.16-2.39-.1-2.4.14-3.94 1.54-3.84 3.5.06 1 .56 1.86 1.42 2.42.73.47 1.66.71 2.64.65 1.29-.07 2.3-.56 3-1.46.54-.7.88-1.6 1.03-2.74.61.37 1.07.86 1.32 1.45.43 1 .45 2.65-.89 3.99-1.18 1.18-2.6 1.69-4.74 1.7-2.38-.02-4.18-.78-5.36-2.27-1.1-1.39-1.67-3.4-1.69-5.99.02-2.59.59-4.6 1.69-5.99 1.18-1.49 2.98-2.25 5.36-2.27 2.4.02 4.23.79 5.45 2.28.6.74 1.05 1.66 1.34 2.74l1.41-.38c-.36-1.32-.92-2.46-1.67-3.39C18.9 1.94 16.7 1.02 13.99 1h-.01c-2.7.02-4.86.94-6.41 2.74C6.05 5.34 5.32 7.6 5.3 10.49v.02c.02 2.89.75 5.15 2.27 6.75 1.55 1.8 3.71 2.72 6.41 2.74h.01c2.4-.02 4.1-.65 5.49-2.04 1.83-1.83 1.78-4.13 1.18-5.54-.43-1.02-1.27-1.85-2.36-2.42v-.7Zm-3.74 4.37c-1.09.06-2.22-.43-2.27-1.49-.04-.78.55-1.66 2.34-1.76.2-.01.4-.02.6-.02.65 0 1.26.06 1.81.18-.2 2.55-1.4 3.03-2.48 3.09Z" />
        </svg>
      );
  }
}
