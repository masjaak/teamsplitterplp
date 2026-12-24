// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

import { PublicNav, PublicFooter } from "./PublicChrome";

describe("public navigation CTA", () => {
  it("renders one unauthenticated acquisition action in desktop and mobile navigation", () => {
    render(<PublicNav />);

    const header = screen.getByRole("banner");
    const desktopActions = header.querySelector(".plp-public-nav-actions");
    expect(desktopActions).not.toBeNull();
    const desktopLinks = within(desktopActions as HTMLElement).getAllByRole("link");
    expect(desktopLinks).toHaveLength(1);
    expect(desktopLinks[0].textContent?.trim()).toBe("Gabung");
    expect(desktopLinks[0].getAttribute("href")).toBe("/sign-up");

    const mobileNav = screen.getByRole("navigation", { name: "Navigasi mobile" });
    expect(within(mobileNav).queryByRole("link", { name: /^Masuk$/ })).toBeNull();
    expect(within(mobileNav).getByRole("link", { name: /^Gabung komunitas$/ })).not.toBeNull();
  });
});

afterEach(cleanup);
it("keeps every original marketing destination in the compact Landing Footer", () => {
  render(<PublicFooter landing />);
  const nav = screen.getByRole("navigation", { name: "Tautan footer" });
  expect(within(nav).getByRole("link", { name: "History" }).getAttribute("href")).toBe("/history");
  expect(within(nav).getByRole("link", { name: "Apps" }).getAttribute("href")).toBe("/sign-in");
});

it("offers PLP HUB from the Landing header, reachable on every width", () => {
  render(<PublicNav showJoinCta={false} />);
  const header = screen.getByRole("banner");
  const hub = within(header).getByRole("link", { name: /^PLP HUB/ });
  expect(hub.getAttribute("href")).toBe("https://plp-hub.pakloginpak.workers.dev/#beranda");
  // Outside .plp-public-nav-actions, which the mobile layout hides.
  expect(hub.closest(".plp-public-nav-actions")).toBeNull();
});
