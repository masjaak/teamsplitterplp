import { statSync } from "node:fs";
import { expect, it } from "vitest";

// What a phone downloads for the landing page. Every file here was multiple MB once.
it.each([
  ["assets/plp-hall/models/hall-new-v3-mobile.glb", 1400],
  ["assets/plp-hall/models/trophy-polished-v2.glb", 1700],
  ["assets/plp-hall/models/flag-polished-v2.glb", 1000],
  ["assets/plp-hall/hero/cards.webp", 100],
  ["assets/plp-hall/hero/ranks.webp", 150],
  ["images/landing-a/season-1-champion-push-rank-rt.webp", 450],
  ["images/landing-a/season-2-champion-kredit-immortal.webp", 450],
  ["images/landing-a/season-3-champion-kerja-bakti-turtle.webp", 450],
])("keeps %s under %i KB", (file, kilobytes) => {
  expect(statSync(`public/${file}`).size / 1024).toBeLessThan(kilobytes);
});
