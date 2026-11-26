// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, ...props }: ComponentProps<"a"> & { to: string }) => <a href={to} {...props} />,
}));
import { FinalCta } from "./LandingSections";
afterEach(cleanup);
it("renders the approved closing invitation with native signup and login destinations", () => {
  render(<FinalCta />);
  expect(screen.getByRole("heading").textContent).toMatch(/BESOK SIBUK LAGI/);
  expect(screen.getByRole("link", { name: "Gabung Komunitas" }).getAttribute("href")).toBe(
    "/sign-up",
  );
  expect(screen.getByRole("link", { name: "Masuk PLP Apps" }).getAttribute("href")).toBe(
    "/sign-in",
  );
  expect(document.querySelector(".plp-closing-prelude p")?.textContent).toBe(
    "PAK, NANTI MALAM LOGIN LAGI?",
  );
  expect(document.querySelector(".plp-closing-symbol img")?.getAttribute("src")).toBe(
    "/assets/plp-hall/hero/mark-mono.png",
  );
  expect(document.querySelector(".plp-closing-circle")).not.toBeNull();
  expect(document.querySelector(".plp-cta-background")).toBeNull();
  expect(screen.getByText("Urusan beres. Room siap.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Kembali ke atas" }).getAttribute("href")).toBe("#home");
});
