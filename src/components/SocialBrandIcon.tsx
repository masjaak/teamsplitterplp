import {
  DiscordLogo,
  FacebookLogo,
  InstagramLogo,
  LinkedinLogo,
  LinkSimple,
  TelegramLogo,
  ThreadsLogo,
  TiktokLogo,
  TwitchLogo,
  WhatsappLogo,
  XLogo,
  YoutubeLogo,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";

// Matched by substring so admin-entered names like "Instagram PLP" or "tiktok" still resolve.
const BRANDS: Array<[test: RegExp, label: string, glyph: Icon]> = [
  [/instagram/i, "Instagram", InstagramLogo],
  [/tiktok/i, "TikTok", TiktokLogo],
  [/youtube/i, "YouTube", YoutubeLogo],
  [/threads/i, "Threads", ThreadsLogo],
  [/discord/i, "Discord", DiscordLogo],
  [/facebook/i, "Facebook", FacebookLogo],
  [/^x$|twitter/i, "X", XLogo],
  [/whatsapp/i, "WhatsApp", WhatsappLogo],
  [/twitch/i, "Twitch", TwitchLogo],
  [/linkedin/i, "LinkedIn", LinkedinLogo],
  [/telegram/i, "Telegram", TelegramLogo],
];

function brandOf(platform: string) {
  const match = BRANDS.find(([test]) => test.test(platform.trim()));
  // Unknown platforms keep their configured name and a neutral link glyph.
  return match
    ? { label: match[1], Glyph: match[2] }
    : { label: platform.trim(), Glyph: LinkSimple };
}

export const socialPlatformLabel = (platform: string) => brandOf(platform).label;

/** Monochrome brand icon link (inherits color), 44×44 target, platform-specific accessible name. */
export function SocialBrandLink({ platform, url }: { platform: string; url: string }) {
  const { label, Glyph } = brandOf(platform);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} Pak Login Pak`}
      title={label}
      className="inline-flex h-11 w-11 items-center justify-center rounded-lg transition-[opacity,transform] duration-150 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current active:scale-95"
    >
      <Glyph size={22} weight="fill" aria-hidden />
    </a>
  );
}
