import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useQueryMock = vi.fn();
const useUserMock = vi.fn();

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: (...args: unknown[]) => useUserMock(...args),
}));

vi.mock("@/lib/use-member-profile-query", () => ({
  useMemberProfileQuery: (...args: unknown[]) => useQueryMock(...args),
}));

vi.mock("@tanstack/react-router", async () => {
  const ReactModule = await import("react");
  return {
    Link: ({
      children,
      to,
      href,
      ...props
    }: {
      children: React.ReactNode;
      to?: string;
      href?: string;
    }) => ReactModule.createElement("a", { href: to ?? href ?? "#", ...props }, children),
  };
});

vi.mock("./PushOptInBanner", () => ({
  PushOptInBanner: () => React.createElement("div", { "data-push-banner": "true" }),
}));

vi.mock("./InstallAppPrompt", () => ({
  InstallAppPrompt: () => React.createElement("div", { "data-install-prompt": "true" }),
}));

vi.mock("./home/HomepageAutoCarousel", () => ({
  HomepageAutoCarousel: ({
    slides,
    renderSlide,
  }: {
    slides: unknown[];
    renderSlide: (slide: unknown, index: number) => React.ReactNode;
  }) =>
    React.createElement(
      "div",
      { "data-home-carousel-mock": "true" },
      slides.map((slide, index) =>
        React.createElement("div", { key: index }, renderSlide(slide, index)),
      ),
      slides.length > 1 ? React.createElement("div", { "data-home-carousel-dots": "true" }) : null,
    ),
}));

vi.mock("@/lib/member-display-name", () => ({
  getPreferredMemberDisplayName: () => "Bapak Test",
}));

vi.mock("@/lib/homepage-slides", async () => {
  const actual =
    await vi.importActual<typeof import("../lib/homepage-slides")>("../lib/homepage-slides");
  return actual;
});

vi.mock("@/lib/in-app-notifications", () => ({
  clearPlpAppBadge: vi.fn(),
  markInAppNotificationSeen: vi.fn(),
}));

import { HomeTab } from "./HomeTab";

const baseSettings = {
  heroImageUrl: null,
  introText: null,
  sosmedLinks: [],
  adminWhatsappNumber: null,
  championPhotoUrl: null,
  championTeamName: null,
  championCaption: null,
  upcomingEvents: [],
  championShowcases: [],
};

beforeEach(() => {
  useQueryMock.mockReset();
  useUserMock.mockReset();
  useUserMock.mockReturnValue({
    isLoaded: true,
    user: {
      id: "user_1",
      fullName: "Bapak Test",
      firstName: "Bapak",
      username: "bapak-test",
      primaryEmailAddress: { emailAddress: "bapak@example.com" },
    },
  });
});

function renderHomeTab({
  profile = null,
  settings = baseSettings,
  stats,
  announcements = [],
}: {
  profile?: unknown;
  settings?: unknown;
  stats?: unknown;
  announcements?: unknown[];
} = {}) {
  const legacyFixtureEvents = Array.isArray(
    (settings as { upcomingEvents?: unknown[] } | null)?.upcomingEvents,
  )
    ? (settings as { upcomingEvents: Array<Record<string, unknown>> }).upcomingEvents.map(
        (event) => ({
          ...event,
          desktopImageUrl: event.imageUrl ?? null,
          actionUrl: event.ctaHref ?? null,
          order: event.sortOrder ?? 0,
        }),
      )
    : [];
  useQueryMock
    .mockImplementationOnce(() => settings)
    .mockImplementationOnce(() => legacyFixtureEvents)
    .mockImplementationOnce(() => profile)
    .mockImplementationOnce(() => settings)
    .mockImplementationOnce(() => stats)
    .mockImplementationOnce(() => stats)
    .mockImplementationOnce(() => announcements)
    .mockImplementationOnce(() => settings);

  return renderToStaticMarkup(React.createElement(HomeTab));
}

describe("HomeTab homepage content", () => {
  it("keeps existing homepage content visible", () => {
    const html = renderHomeTab();

    expect(html).toContain("Pak Login Pak");
    expect(html).toContain("Home PLP");
    expect(html).toContain("Jadwal mabar");
    expect(html).toContain("Komunitas PLP");
  });

  it("hides the Upcoming Event section when no active slide exists", () => {
    const html = renderHomeTab();

    expect(html).not.toContain('data-home-upcoming-section="true"');
  });

  it("renders the Upcoming Event section when active slide data exists", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        upcomingEvents: [
          {
            id: "event-1",
            title: "Season 8 Grand Final",
            subtitle: "Best of 7 bracket night",
            imageUrl: "https://cdn.example.com/event-1.png",
            mobileImageUrl: null,
            badge: "Final Night",
            ctaLabel: "Lihat detail",
            ctaHref: "/jadwal",
            isActive: true,
            sortOrder: 1,
            startsAt: null,
            endsAt: null,
          },
        ],
      },
    });

    expect(html).toContain('data-home-upcoming-section="true"');
    expect(html).toContain("Season 8 Grand Final");
    expect(html).toContain("Agenda yang lagi disiapin");
  });

  it("keeps member-home event poster artwork unobstructed and moves the title below it", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        upcomingEvents: [
          {
            id: "event-1",
            title: "Season 8 Grand Final dengan judul yang sangat panjang",
            subtitle: "Description that must stay out of the poster",
            imageUrl: "https://cdn.example.com/event-1.png",
            mobileImageUrl: null,
            badge: "Final Night",
            ctaLabel: "Lihat detail",
            ctaHref: "/jadwal",
            isActive: true,
            sortOrder: 1,
            startsAt: null,
            endsAt: null,
          },
        ],
      },
    });

    const mediaIndex = html.indexOf('data-home-event-media="true"');
    const titleRowIndex = html.indexOf('data-home-event-title-row="action"');

    expect(mediaIndex).toBeGreaterThan(-1);
    expect(titleRowIndex).toBeGreaterThan(mediaIndex);
    expect(html).toContain('data-home-upcoming-card="memberHome"');
    expect(html).toContain('class="truncate');
    expect(html).toContain("h-12");
    expect(html).toContain("object-contain");
    expect(html).toContain('href="/jadwal"');
    expect(html).toContain(
      'aria-label="Buka Season 8 Grand Final dengan judul yang sangat panjang"',
    );
    expect(html).toContain('data-home-event-chevron="true"');
    expect(html).not.toContain('data-home-slide-copy="event"');
    expect(html).not.toContain('data-home-slide-badge="event"');
    expect(html).not.toContain('data-home-slide-subtitle="event"');
    expect(html).not.toContain('data-home-slide-cta="true"');
    expect(html).not.toContain("Description that must stay out of the poster");
    expect(html).not.toContain("Final Night");
    expect(html).not.toContain("Lihat detail");
  });

  it("renders a static upcoming event card when only one slide exists", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        upcomingEvents: [
          {
            id: "event-1",
            title: "Solo Slide",
            subtitle: null,
            imageUrl: "https://cdn.example.com/event-1.png",
            mobileImageUrl: null,
            badge: null,
            ctaLabel: null,
            ctaHref: null,
            isActive: true,
            sortOrder: 1,
            startsAt: null,
            endsAt: null,
          },
        ],
      },
    });

    expect(html).toContain("Solo Slide");
    expect(html).not.toContain('data-home-carousel-dots="true"');
    expect(html).not.toContain('data-home-slide-subtitle="event"');
  });

  it("renders the champion showcase carousel when multiple showcase slides exist", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        championShowcases: [
          {
            id: "champ-1",
            seasonLabel: "Season 1",
            title: "Juara pembuka",
            subtitle: "Roster perdana PLP",
            championTeamName: "KREDIT IMMORTAL",
            imageUrl: "https://cdn.example.com/champ-1.png",
            mobileImageUrl: null,
            ctaLabel: "Lihat roster",
            ctaHref: "/history",
            isActive: true,
            sortOrder: 1,
          },
          {
            id: "champ-2",
            seasonLabel: "Season 2",
            title: "Juara kedua",
            subtitle: "Comeback playoff",
            championTeamName: "Night Fathers",
            imageUrl: "https://cdn.example.com/champ-2.png",
            mobileImageUrl: null,
            ctaLabel: "Detail season",
            ctaHref: "/jadwal",
            isActive: true,
            sortOrder: 2,
          },
        ],
      },
    });

    expect(html).toContain('data-home-champion-section="true"');
    expect(html).toContain("Hall of fame lintas season");
    expect(html).toContain('data-home-carousel-dots="true"');
  });

  it("keeps the member event row and champion overlay independently compact", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        upcomingEvents: [
          {
            id: "event-1",
            title: "Season 8 Grand Final",
            subtitle: "Best of 7 bracket night dengan rundown padat sampai larut",
            imageUrl: "https://cdn.example.com/event-1.png",
            mobileImageUrl: null,
            badge: "Final Night",
            ctaLabel: "Lihat detail",
            ctaHref: "/jadwal",
            isActive: true,
            sortOrder: 1,
            startsAt: null,
            endsAt: null,
          },
        ],
        championShowcases: [
          {
            id: "champ-1",
            seasonLabel: "Season 1",
            title: "Juara pembuka yang langsung bikin nama",
            subtitle: "Roster perdana PLP yang sapu bracket sampai grand final",
            championTeamName: "KREDIT IMMORTAL",
            imageUrl: "https://cdn.example.com/champ-1.png",
            mobileImageUrl: null,
            ctaLabel: "Lihat roster",
            ctaHref: "/history",
            isActive: true,
            sortOrder: 1,
          },
        ],
      },
    });

    expect(html).toContain('data-home-event-title-row="action"');
    expect(html).toContain('data-home-slide-copy="champion"');
    expect(html).not.toContain('data-home-slide-title="event"');
    expect(html).toContain('data-home-slide-title="champion"');
    expect(html).toContain("max-w-[74%]");
    expect(html).toContain("text-[1.06rem]");
    expect(html).toContain("hidden max-w-[26ch] line-clamp-1");
    expect(html).toContain("min-[390px]:block");
  });

  it("renders no fake interaction or chevron when an event has no action", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        upcomingEvents: [
          {
            id: "event-1",
            title: "Informational Event",
            subtitle: "Extra detail",
            imageUrl: "https://cdn.example.com/event-1.png",
            mobileImageUrl: null,
            badge: "Category",
            ctaLabel: null,
            ctaHref: null,
            isActive: true,
            sortOrder: 1,
            startsAt: null,
            endsAt: null,
          },
        ],
      },
    });

    expect(html).toContain('data-home-event-title-row="informational"');
    expect(html).not.toContain('data-home-event-title-row="action"');
    expect(html).not.toContain('data-home-event-chevron="true"');
    expect(html).not.toContain('aria-label="Buka Informational Event"');
    expect(html).not.toContain("Extra detail");
    expect(html).not.toContain("Category");
  });

  it("falls back to a compact champion label when the admin title repeats the team name", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        championShowcases: [
          {
            id: "champ-1",
            seasonLabel: "Season 3",
            title: "Juara KREDIT IMMORTAL",
            subtitle: "Grand final 3-1",
            championTeamName: "KREDIT IMMORTAL",
            imageUrl: "https://cdn.example.com/champ-1.png",
            mobileImageUrl: null,
            ctaLabel: "Lihat roster",
            ctaHref: "/history",
            isActive: true,
            sortOrder: 1,
          },
        ],
      },
    });

    expect(html).toMatch(/data-home-slide-label="champion"[^>]*>Champion Season 3</);
    expect(html).toMatch(/data-home-slide-title="champion"[^>]*>KREDIT IMMORTAL</);
  });

  it("falls back to the legacy champion card when no managed showcase slides exist", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        championPhotoUrl: "https://cdn.example.com/legacy-champion.png",
        championTeamName: "KREDIT IMMORTAL",
        championCaption: "Juara Season 2",
        championShowcases: [],
      },
    });

    expect(html).not.toContain('data-home-champion-section="true"');
    expect(html).toContain("KREDIT IMMORTAL");
    expect(html).toContain("Juara Season 2");
  });

  it("hides the champion section safely when no managed or legacy fallback data exists", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        championPhotoUrl: null,
        championTeamName: null,
        championCaption: null,
        championShowcases: [],
      },
    });

    expect(html).not.toContain('data-home-champion-section="true"');
    expect(html).not.toContain("Hall of Fame");
    expect(html).not.toContain("Juara Komunitas");
  });

  it("does not crash when upcomingEvents is undefined or malformed", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        upcomingEvents: undefined,
      },
    });

    expect(html).toContain("Halo, Bapak Test");
    expect(html).not.toContain('data-home-upcoming-section="true"');
  });

  it("uses controlled poster and title fallbacks for incomplete active slides", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        upcomingEvents: [
          {
            id: "event-1",
            title: "",
            subtitle: null,
            imageUrl: null,
            mobileImageUrl: null,
            badge: null,
            ctaLabel: null,
            ctaHref: null,
            isActive: true,
            sortOrder: 1,
            startsAt: null,
            endsAt: null,
          },
        ],
      },
    });

    expect(html).toContain("Halo, Bapak Test");
    expect(html).toContain('data-home-upcoming-section="true"');
    expect(html).toContain('data-home-event-media="true"');
    expect(html).toContain("Upcoming Event");
    expect(html).toContain('data-home-event-title-row="informational"');
    expect(html).toContain("lucide-calendar");
  });

  it("does not render a broken CTA when href is empty", () => {
    const html = renderHomeTab({
      settings: {
        ...baseSettings,
        upcomingEvents: [
          {
            id: "event-1",
            title: "No CTA",
            subtitle: null,
            imageUrl: "https://cdn.example.com/event-1.png",
            mobileImageUrl: null,
            badge: null,
            ctaLabel: "CTA Unik",
            ctaHref: null,
            isActive: true,
            sortOrder: 1,
            startsAt: null,
            endsAt: null,
          },
        ],
      },
    });

    expect(html).toContain("No CTA");
    expect(html).not.toContain("CTA Unik");
    expect(html).not.toContain('data-home-slide-cta="true"');
  });

  it("does not expose raw Clerk identifiers in homepage markup", () => {
    const html = renderHomeTab();

    expect(html).not.toContain("user_1");
    expect(html).not.toContain("bapak@example.com");
  });
});
