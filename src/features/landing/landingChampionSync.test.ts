import { describe, expect, it } from "vitest";
import {
  LANDING_PUBLISHED_AFTER,
  landingRuntimeQueryConfig,
  parsePublishedChampionShowcases,
} from "./landingPublicApi";

const ENV = {
  VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
  VITE_PLP_RUNTIME_ENVIRONMENT: "production",
};

const slide = (id: string, updatedAt: unknown) => ({
  id,
  seasonLabel: "Season 4",
  championTeamName: "Tim Baru",
  imageUrl: "https://media.example/new.webp",
  isActive: true,
  createdAt: updatedAt,
  updatedAt,
});
const body = (championShowcases: unknown) => ({ status: "success", value: { championShowcases } });

// Publication states: missing/malformed → none; updatedAt ≤ cutoff → existing artwork kept;
// updatedAt > cutoff → replaces/adds a champion slide.
describe("landing champion showcase sync (Admin → Community Settings → Champion Showcase)", () => {
  // The worker-side equality check lives in worker.test.ts (the .mjs worker has no types).
  it("queries the anonymous community settings through plp-runtime", () => {
    expect(landingRuntimeQueryConfig(ENV, "community:getCommunitySettings")).toEqual({
      url: "https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-runtime",
      key: "sb_publishable_testfixture",
      runtimeEnvelope: true,
      body: '{"kind":"query","path":"community:getCommunitySettings","args":{}}',
    });
    expect(landingRuntimeQueryConfig({}, "community:getCommunitySettings")).toBeNull();
  });

  it("keeps only slides published after the cutoff", () => {
    const after = LANDING_PUBLISHED_AFTER + 1;
    const slides = parsePublishedChampionShowcases(
      body([slide("old", LANDING_PUBLISHED_AFTER), slide("new", after), slide("bad", "x"), null]),
    );
    expect(slides.map((item) => item.id)).toEqual(["new"]);
  });

  it("does not publish an old slide that a reorder or toggle touched after the cutoff", () => {
    // Admin reorder/toggle bumps updatedAt on every slide; only slides created after the cutoff count.
    const reordered = { ...slide("old", LANDING_PUBLISHED_AFTER + 5), createdAt: 1 };
    const created = { ...slide("new", LANDING_PUBLISHED_AFTER + 5), createdAt: LANDING_PUBLISHED_AFTER + 1 };
    expect(parsePublishedChampionShowcases(body([reordered, created])).map((s) => s.id)).toEqual([
      "new",
    ]);
  });

  it("returns no slides for a failed or malformed response", () => {
    expect(parsePublishedChampionShowcases({ status: "error" })).toEqual([]);
    expect(parsePublishedChampionShowcases(body("nope"))).toEqual([]);
    expect(parsePublishedChampionShowcases(null)).toEqual([]);
  });
});
