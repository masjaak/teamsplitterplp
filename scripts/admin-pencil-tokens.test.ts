import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("keeps the Admin V01.1 native palette and type pairing scoped to Admin", () => {
  const css = readFileSync("src/features/admin/shared/shell/adminDesign.css", "utf8");
  const admin = css.match(/\.plp-admin\s*\{([^}]+)\}/)?.[1];
  // PLP-Admin-Dashboard-V01.1.pen, variables and ADMIN-V01.1-DESIGN-SYSTEM-SYNC.md.
  for (const [token, color] of Object.entries({
    "surface-frame": "#f5f4f0",
    surface: "#fdfcf9",
    ink: "#171815",
    "ink-secondary": "#55564f",
    line: "#c6c6ba",
    "admin-selected": "#ffde50",
  }))
    expect(admin).toContain(`--${token}: ${color};`);
  expect(admin).toContain('"PLP Member Interface"');
});

it("includes portalled Admin dialog and menu surfaces only while the Admin shell is mounted", () => {
  const css = readFileSync("src/features/admin/shared/shell/adminDesign.css", "utf8");
  expect(css).toContain('body:has(.plp-admin) :is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]),');
  expect(css).toContain('body:has(.plp-admin) :is([role="dialog"], [role="alertdialog"]) :is(h1, h2, h3),');
});
