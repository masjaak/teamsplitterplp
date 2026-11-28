import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Values copied from PLP-Member-App-V01.3.pen `variables` (native design source).
const PEN_TOKENS: Record<string, string> = {
  "--m-surface-base": "#F5F4F0",
  "--m-surface-raised": "#FDFCF9",
  "--m-surface-subtle": "#ECEBE6",
  "--m-surface-inverse": "#171815",
  "--m-text-primary": "#171815",
  "--m-text-secondary": "#55564F",
  "--m-border-default": "#C6C6BA",
  "--m-border-control": "#73756A",
  "--m-accent-primary": "#FFDE50",
  "--m-accent-hover": "#FFE77B",
  "--m-status-error": "#9D362A",
  "--m-radius-control": "6px",
  "--m-radius-surface": "12px",
  "--m-radius-button": "14px",
  "--m-radius-feature": "20px",
};

const css = readFileSync(new URL("./member-redesign.css", import.meta.url), "utf8");
const root = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const shell = readFileSync(new URL("../components/MobileShell.tsx", import.meta.url), "utf8");

describe("member redesign tokens (Pen V01.3)", () => {
  it.each(Object.entries(PEN_TOKENS))("%s = %s", (name, value) => {
    expect(css).toMatch(new RegExp(`${name}:\\s*${value};`, "i"));
  });

  it("is scoped to the member shell so landing and admin stay untouched", () => {
    const selectors = css.match(/^[^@\s/*}][^{}]*\{/gm) ?? [];
    for (const selector of selectors) expect(selector).toContain(".plp-app-shell");
  });

  it("is loaded after every legacy layer, followed only by member area sheets", () => {
    const imports = [...root.matchAll(/@import\s+"([^"]+)"/g)].map((m) => m[1]);
    const at = imports.indexOf("./styles/member-redesign.css");
    expect(at).toBeGreaterThan(-1);
    expect(imports.slice(at + 1).every((path) => path.startsWith("./styles/member/"))).toBe(true);
  });
});

describe("member shell matches the Pen header/nav frames", () => {
  it("drops the legacy status marker that has no design frame", () => {
    expect(shell).not.toContain("plp-status-marker");
  });

  it("marks the active item with only the yellow rounded frame (no underline)", () => {
    expect(shell).not.toContain("plp-m-nav-indicator");
    expect(css).not.toContain("plp-m-nav-indicator");
    const desktopActive = css.match(/\.plp-desktop-nav a\[aria-current="page"\]\s*\{([^}]*)\}/)?.[1];
    expect(desktopActive).toContain("background: var(--m-accent-primary)");
    expect(desktopActive).not.toContain("border-bottom");
    expect(css).toMatch(/\.plp-mobile-nav a\[aria-current="page"\]\s*\{[^}]*background:\s*var\(--m-accent-primary\)/s);
  });

  it("uses 56px mobile destinations with the 14px button radius", () => {
    expect(css).toMatch(
      /\.plp-mobile-nav a\s*\{[^}]*min-height:\s*56px;[^}]*border-radius:\s*var\(--m-radius-button\);/s,
    );
  });

  it("respects reduced motion", () => {
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});

describe("batch A: Phosphor icons, Akun button, shared button", () => {
  it("uses Phosphor (selective SSR imports) instead of lucide in the shell", () => {
    expect(shell).not.toContain('from "lucide-react"');
    expect(shell).toMatch(/from "@phosphor-icons\/react\/ssr"/);
    for (const icon of [
      "House",
      "GameController",
      "MapTrifold",
      "Clock",
      "IdentificationCard",
      "Bell",
    ])
      expect(shell).toContain(icon);
  });

  it("opens the Clerk account modal from the Akun button (no custom account logic)", () => {
    expect(shell).toContain("openUserProfile()");
    expect(shell).toMatch(/>\s*Akun\s*</);
  });

  it("defines the keycap button from Pen Cbevr/ZtxZk (48px face, press depth 1px)", () => {
    expect(css).toMatch(/\.plp-m-btn\s*\{[^}]*min-height:\s*48px;/s);
    expect(css).toMatch(/\.plp-m-btn:active[^{]*\{[^}]*translateY\(1px\)/s);
  });
});
