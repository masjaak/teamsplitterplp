// @vitest-environment happy-dom
import { render, screen, within } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

import { PublicNav } from "./PublicChrome";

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
