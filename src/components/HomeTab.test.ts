import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getFunctionName } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Home follows Pen V01.3 frames Gux6j (390) / OGo6M (1440). Data contracts are unchanged.
let data: Record<string, unknown> = {};
const useQueryMock = vi.fn((ref: unknown, args: unknown) =>
  args === "skip" ? undefined : data[getFunctionName(ref as never)],
);

vi.mock("convex/react", () => ({
  useQuery: (...a: unknown[]) => useQueryMock(...(a as [unknown, unknown])),
}));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ isLoaded: true, user: { id: "user_1", fullName: "Bapak Test" } }),
}));
vi.mock("@tanstack/react-router", async () => {
  const R = await import("react");
  return {
    Link: ({ children, to, ...p }: { children: React.ReactNode; to?: string }) =>
      R.createElement("a", { href: to ?? "#", ...p }, children),
  };
});
vi.mock("./PushOptInBanner", () => ({
  PushOptInBanner: () => React.createElement("div", { "data-push-banner": "true" }),
}));
vi.mock("./InstallAppPrompt", () => ({
  InstallAppPrompt: () => React.createElement("div", { "data-install-prompt": "true" }),
}));
vi.mock("@/lib/member-display-name", () => ({ getPreferredMemberDisplayName: () => "Bapak Test" }));
vi.mock("@/lib/in-app-notifications", () => ({
  clearPlpAppBadge: vi.fn(),
  markInAppNotificationSeen: vi.fn(),
}));

import { HomeTab } from "./HomeTab";

const settings = {
  heroImageUrl: null,
  introText: null,
  sosmedLinks: [],
  championPhotoUrl: null,
  championTeamName: null,
  championCaption: null,
  championShowcases: [],
};
const event = (over: Record<string, unknown> = {}) => ({
  id: "e1",
  title: "Charity Match",
  subtitle: "Fun Match Amal bareng Tim Anomali.",
  desktopImageUrl: "https://img/e1.webp",
  mobileImageUrl: null,
  actionUrl: null,
  order: 0,
  updatedAt: 1,
  ...over,
});
const showcase = (over: Record<string, unknown> = {}) => ({
  id: "s3",
  seasonLabel: "Season 3",
  title: "",
  subtitle: "Juara turnamen PLP Season 3.",
  championTeamName: "Kerja Bakti Turtle",
  imageUrl: "https://img/s3.png",
  mobileImageUrl: null,
  ctaLabel: null,
  ctaHref: null,
  isActive: true,
  sortOrder: 0,
  createdAt: 1,
  updatedAt: 1,
  hasImage: true,
  willAppearOnHomepage: true,
  ...over,
});

const render = () => renderToStaticMarkup(React.createElement(HomeTab));

beforeEach(() => {
  data = {
    "community:getCommunitySettings": settings,
    "landingAssets:listUpcomingEventPublic": [],
    "profiles:getMyProfile": { ingameNickname: "bapak" },
    "push:listLatestAnnouncements": [],
    "playerHistory:getPlayerHistoryPage": { items: [], nextCursor: null, hasMore: false },
  };
});

describe("Home (Pen V01.3)", () => {
  it("renders the Pen section order: intro, carousels, Pengumuman, Aktivitas, Tetap terhubung", () => {
    data["landingAssets:listUpcomingEventPublic"] = [event()];
    data["community:getCommunitySettings"] = { ...settings, championShowcases: [showcase()] };
    const html = render();
    const order = [
      "Halo, Bapak Test.",
      "UPCOMING EVENTS",
      "HALL OF CHAMPIONS",
      "Pengumuman PLP",
      "Aktivitas Kamu",
      "Tetap terhubung",
    ];
    const positions = order.map((t) => html.indexOf(t));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(html).toContain("Agenda, para juara, dan jejak mainmu.");
  });

  it("drops the legacy hero, stats and feature rail that have no Pen frame", () => {
    const html = render();
    expect(html).not.toContain("Apa itu Pak Login Pak?");
    expect(html).not.toContain("What happens after login");
    expect(html).not.toContain("member-v2");
  });

  it("keeps contextual install and push prompts", () => {
    const html = render();
    expect(html).toContain('data-install-prompt="true"');
    expect(html).toContain('data-push-banner="true"');
  });

  it("event card: description below the poster and a disabled detail button without a URL", () => {
    data["landingAssets:listUpcomingEventPublic"] = [event()];
    const html = render();
    expect(html).toContain("Fun Match Amal bareng Tim Anomali.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Detail belum tersedia<\/button>/);
  });

  it("event card: a real action URL becomes the primary button", () => {
    data["landingAssets:listUpcomingEventPublic"] = [event({ actionUrl: "/jadwal" })];
    const html = render();
    expect(html).toMatch(
      /<a[^>]*href="\/jadwal"[^>]*class="plp-m-btn[^"]*"[^>]*>Lihat detail<\/a>/,
    );
    expect(html).not.toContain("Detail belum tersedia");
  });

  it("hides the events carousel when there is no active event", () => {
    expect(render()).not.toContain("UPCOMING EVENTS");
  });

  it("champion card: season label, team title, disabled results without a link", () => {
    data["community:getCommunitySettings"] = { ...settings, championShowcases: [showcase()] };
    const html = render();
    expect(html).toContain("HALL OF CHAMPIONS · Season 3");
    expect(html).toContain("Kerja Bakti Turtle");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Lihat Hasil<\/button>/);
  });

  it("legacy single champion still opens the roster dialog", () => {
    data["community:getCommunitySettings"] = {
      ...settings,
      championTeamName: "KREDIT IMMORTAL",
      championPhotoUrl: "https://img/c.png",
    };
    const html = render();
    expect(html).toContain("KREDIT IMMORTAL");
    expect(html).toContain("Lihat roster");
  });

  it("announcements: Pen empty copy, and list items when present", () => {
    expect(render()).toContain("Belum ada pengumuman di luar agenda turnamen.");
    data["push:listLatestAnnouncements"] = [
      { _id: "a1", title: "Server maintenance", body: "Malam ini.", sentAt: 1 },
    ];
    expect(render()).toContain("Server maintenance");
  });

  it("activity: latest match line and the History tertiary button", () => {
    data["playerHistory:getPlayerHistoryPage"] = {
      items: [
        {
          key: "m",
          type: "match",
          timestamp: 1,
          data: {
            _id: "m",
            tournamentId: "t",
            roomCode: "R",
            matchId: "x",
            teamName: "A",
            opponentTeamName: "B",
            roundLabel: "Round 2",
            result: "loss",
            scoreFor: 0,
            scoreAgainst: 1,
          },
        },
      ],
      nextCursor: null,
      hasMore: false,
    };
    const html = render();
    expect(html).toContain("Match terakhir · Round 2 · 0–1");
    expect(html).toMatch(/href="\/history"[^>]*class="plp-m-btn plp-m-btn--tertiary/);
  });

  it("activity: asks for history only with limit 1", () => {
    render();
    const call = useQueryMock.mock.calls.find(
      ([ref]) => getFunctionName(ref as never) === "playerHistory:getPlayerHistoryPage",
    );
    expect(call?.[1]).toEqual({ limit: 1 });
  });

  it("socials from settings fall back to PLP defaults, plus the merch link", () => {
    const html = render();
    expect(html).toContain("https://discord.gg/pakloginpak");
    expect(html).toContain('href="/merch"');
    expect(html).toContain("Buka official merch");
  });

  it("loading: sections reserve space instead of collapsing", () => {
    data = {};
    const html = render();
    expect(html).toContain('aria-busy="true"');
  });
});
