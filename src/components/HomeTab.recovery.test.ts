import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/HomeTab.tsx", "utf8");

describe("Home section query recovery", () => {
  it("moves every Home query into its owning child section", () => {
    const homeBody = source.slice(
      source.indexOf("export function HomeTab()"),
      source.indexOf("function HomeSectionBoundary"),
    );

    expect(homeBody).not.toContain("useQuery(");
    expect(source).toContain("function HomeCoreGreeting");
    expect(source).toContain("function HomeUpcomingEventSection");
    expect(source).toContain("function HomeCommunityStatsSection");
    expect(source).toContain("function HomeRoomSummarySection");
    expect(source).toContain("function HomeAnnouncementsSection");
  });

  it("isolates core and optional owners without changing the canonical event query", () => {
    expect(source.match(/<HomeSectionBoundary/g)?.length).toBeGreaterThanOrEqual(8);
    expect(source).toContain("<RouteErrorBoundary fallback={(retry) =>");
    expect(source).toContain("Bagian ini belum berhasil dimuat.");
    expect(source).toContain("Upcoming Event belum berhasil dimuat.");
    expect(source).toContain("Pengumuman belum berhasil dimuat.");
    expect(source).toContain("Statistik komunitas belum berhasil dimuat.");
    expect(source).toContain("Room terbaru belum berhasil dimuat.");
    expect(source).toContain("anyApi.landingAssets.listUpcomingEventPublic");
    expect(source).not.toContain("communitySettings.upcomingEvents");
  });

  it("keeps loading, empty, error, and retry copy local", () => {
    expect(source).toContain("Memuat Upcoming Event…");
    expect(source).toContain("Belum ada announcement baru.");
    expect(source).toContain("Coba lagi tanpa perlu memuat ulang seluruh halaman.");
    expect(source).toContain("Coba Lagi");
    expect(source).not.toContain("window.location.reload()");
  });
});
