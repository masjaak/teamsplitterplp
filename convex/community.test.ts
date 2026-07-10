import { describe, expect, it } from "vitest";
import {
  normalizeChampionShowcasesForRead,
  normalizeChampionShowcaseRecord,
  normalizeSocialLinksForRead,
  normalizeUpcomingEventsForRead,
  normalizeUpcomingEventRecord,
} from "./community";
import {
  buildChampionShowcaseSlide,
  buildUpcomingEventSlide,
  reorderSlidesByIds,
  selectPublicChampionShowcases,
  selectPublicUpcomingEvents,
  toggleSlideActive,
} from "../src/lib/homepage-slides";

const STORAGE_ID = "storage_mock_1" as never;

describe("community homepage slide helpers", () => {
  it("returns empty public arrays when no homepage slide data exists", () => {
    expect(selectPublicUpcomingEvents(undefined)).toEqual([]);
    expect(selectPublicChampionShowcases(null)).toEqual([]);
    expect(normalizeUpcomingEventsForRead(undefined)).toEqual([]);
    expect(normalizeChampionShowcasesForRead(undefined)).toEqual([]);
    expect(normalizeSocialLinksForRead(undefined)).toEqual([]);
  });

  it("filters inactive, imageless, and expired upcoming slides from the public homepage", () => {
    const now = Date.parse("2026-07-10T00:00:00Z");
    const visible = buildUpcomingEventSlide(
      {
        id: "visible",
        title: "Season 4 Finals",
        imageUrl: "https://cdn.example.com/finals.png",
        isActive: true,
        sortOrder: 2,
        startsAt: now + 86_400_000,
      },
      now,
    );
    const inactive = buildUpcomingEventSlide(
      {
        id: "inactive",
        title: "Inactive",
        imageUrl: "https://cdn.example.com/inactive.png",
        isActive: false,
        sortOrder: 1,
      },
      now,
    );
    const imageless = buildUpcomingEventSlide(
      {
        id: "imageless",
        title: "Imageless",
        imageUrl: null,
        isActive: true,
        sortOrder: 3,
      },
      now,
    );
    const expired = buildUpcomingEventSlide(
      {
        id: "expired",
        title: "Expired",
        imageUrl: "https://cdn.example.com/expired.png",
        isActive: true,
        sortOrder: 4,
        endsAt: now - 1,
      },
      now,
    );

    expect(selectPublicUpcomingEvents([inactive, imageless, expired, visible], now)).toEqual([
      expect.objectContaining({ id: "visible" }),
    ]);
  });

  it("filters inactive and imageless champion showcases from the public homepage", () => {
    const visible = buildChampionShowcaseSlide({
      id: "visible",
      seasonLabel: "Season 1",
      championTeamName: "KREDIT IMMORTAL",
      title: "Juara musim perdana",
      imageUrl: "https://cdn.example.com/champion.png",
      isActive: true,
      sortOrder: 2,
    });
    const inactive = buildChampionShowcaseSlide({
      id: "inactive",
      seasonLabel: "Season 2",
      championTeamName: "Night Fathers",
      title: "Tidak tampil",
      imageUrl: "https://cdn.example.com/champion-2.png",
      isActive: false,
      sortOrder: 1,
    });
    const imageless = buildChampionShowcaseSlide({
      id: "imageless",
      seasonLabel: "Season 3",
      championTeamName: "No Banner",
      title: "Tidak tampil",
      imageUrl: null,
      isActive: true,
      sortOrder: 3,
    });

    expect(selectPublicChampionShowcases([inactive, imageless, visible])).toEqual([
      expect.objectContaining({ id: "visible" }),
    ]);
  });

  it("requires an image before an upcoming event slide can be activated", () => {
    expect(() =>
      normalizeUpcomingEventRecord({
        id: "slide-1",
        title: "Final Week",
        isActive: true,
      }),
    ).toThrow("Image utama wajib diisi sebelum slide diaktifkan.");
  });

  it("normalizes malformed read-side slide data without throwing", () => {
    expect(
      normalizeUpcomingEventsForRead([
        null,
        {
          title: "Legacy upcoming",
          isActive: true,
          sortOrder: "4",
          imageStorageId: null,
        },
      ]),
    ).toEqual([
      expect.objectContaining({
        id: "legacy-upcoming-2",
        title: "Legacy upcoming",
        isActive: true,
        sortOrder: 4,
      }),
    ]);

    expect(
      normalizeChampionShowcasesForRead([
        undefined,
        {
          seasonLabel: "Season 7",
          championTeamName: "Ayah Ngesplit",
          isActive: true,
          imageStorageId: null,
        },
      ]),
    ).toEqual([
      expect.objectContaining({
        id: "legacy-champion-2",
        seasonLabel: "Season 7",
        championTeamName: "Ayah Ngesplit",
      }),
    ]);
  });

  it("auto-generates champion showcase titles and clears broken CTA state", () => {
    const slide = normalizeChampionShowcaseRecord({
      id: "champ-1",
      seasonLabel: "Season 7",
      championTeamName: "Ayah Ngesplit",
      title: "",
      ctaLabel: "Lihat roster",
      ctaHref: "",
      imageStorageId: STORAGE_ID,
      isActive: true,
    });

    expect(slide.title).toBe("Juara Ayah Ngesplit");
    expect(slide.ctaLabel).toBeUndefined();
    expect(slide.ctaHref).toBeUndefined();
  });

  it("drops malformed social links from old community settings rows", () => {
    expect(
      normalizeSocialLinksForRead([
        { platform: "discord", username: "pakloginpak", url: "https://discord.gg/pakloginpak" },
        { platform: "instagram", username: "", url: "https://instagram.com/pakloginpak" },
        null,
      ]),
    ).toEqual([
      {
        platform: "discord",
        username: "pakloginpak",
        url: "https://discord.gg/pakloginpak",
      },
    ]);
  });

  it("supports reorder and toggle helpers used by admin mutations", () => {
    const reordered = reorderSlidesByIds(
      [
        { id: "a", sortOrder: 1, isActive: false },
        { id: "b", sortOrder: 2, isActive: false },
        { id: "c", sortOrder: 3, isActive: true },
      ],
      ["c", "a", "b"],
    );

    expect(reordered.map((slide) => `${slide.id}:${slide.sortOrder}`)).toEqual([
      "c:1",
      "a:2",
      "b:3",
    ]);

    expect(toggleSlideActive(reordered, "a", true)).toEqual([
      expect.objectContaining({ id: "c", isActive: true }),
      expect.objectContaining({ id: "a", isActive: true }),
      expect.objectContaining({ id: "b", isActive: false }),
    ]);
  });
});
