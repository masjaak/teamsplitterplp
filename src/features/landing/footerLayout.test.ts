import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync("src/features/landing/landingEditorial.css", "utf8");

// Owner feedback 2026-11-29: footer nav must sit at the true center of the footer on desktop.
it("centers the landing footer nav with a symmetric three-column grid on desktop", () => {
  const desktop = css.slice(
    css.indexOf("@media (min-width: 1024px)", css.indexOf(".plp-home .plp-public-footer-top")),
  );
  expect(desktop).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
  expect(desktop).toMatch(/\.plp-home \.plp-public-footer-social\s*\{[^}]*justify-self:\s*end/);
});
