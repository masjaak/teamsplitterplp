import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/HomeTab.tsx", "utf8");

describe("Home section query recovery", () => {
  it("keeps every query inside its owning section, never in the page body", () => {
    const homeBody = source.slice(
      source.indexOf("export function HomeTab"),
      source.indexOf("function HomeSectionBoundary"),
    );
    expect(homeBody).not.toContain("useQuery(");
    for (const owner of [
      "HomeCoreGreeting",
      "HomeUpcomingEventSection",
      "HomeAnnouncementsSection",
      "HomeActivitySection",
    ])
      expect(source).toContain(`function ${owner}`);
  });

  it("wraps each section in a local retry boundary with the canonical event query", () => {
    expect(source).toContain("<RouteErrorBoundary fallback={(retry) =>");
    for (const title of [
      "Home member belum berhasil dimuat.",
      "Upcoming Event belum berhasil dimuat.",
      "Hall of Champions belum berhasil dimuat.",
      "Pengumuman belum berhasil dimuat.",
      "Aktivitas belum berhasil dimuat.",
    ])
      expect(source).toContain(title);
    expect(source).toContain("anyApi.landingAssets.listUpcomingEventPublic");
    expect(source).not.toContain("communitySettings.upcomingEvents");
  });

  it("keeps loading, empty, error and retry copy local", () => {
    expect(source).toContain("Memuat Upcoming Event…");
    expect(source).toContain("Belum ada pengumuman di luar agenda turnamen.");
    expect(source).toContain("Coba lagi tanpa perlu memuat ulang seluruh halaman.");
    expect(source).toContain("Coba Lagi");
    expect(source).not.toContain("window.location.reload()");
  });
});
