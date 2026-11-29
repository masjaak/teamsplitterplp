// @vitest-environment happy-dom

import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a>,
}));

import { AdminBreadcrumb } from "./AdminBreadcrumb";

afterEach(cleanup);

function crumbs() {
  return screen.getAllByRole("listitem").map((li) => li.textContent);
}

describe("AdminBreadcrumb", () => {
  it("shows only Admin on the dashboard", () => {
    render(<AdminBreadcrumb currentPath="/admin" sectionTitle="Ringkasan" title="Ringkasan" />);
    expect(crumbs()).toEqual(["Admin"]);
    expect(screen.getByText("Admin").getAttribute("aria-current")).toBe("page");
  });

  it("links Admin and marks the section as current", () => {
    render(
      <AdminBreadcrumb
        currentPath="/admin/tournaments"
        sectionTitle="Tournament Management"
        title="Tournament Management"
      />,
    );
    expect(crumbs()).toEqual(["Admin", "Tournament Management"]);
    expect(screen.getByText("Admin").getAttribute("href")).toBe("/admin");
    expect(screen.getByText("Tournament Management").getAttribute("aria-current")).toBe("page");
  });

  it("adds the page title under its section on a sub-page", () => {
    render(
      <AdminBreadcrumb
        currentPath="/admin/tournaments"
        sectionTitle="Tournament Management"
        title="Buat turnamen"
      />,
    );
    expect(crumbs()).toEqual(["Admin", "Tournament Management", "Buat turnamen"]);
    expect(screen.getByText("Tournament Management").getAttribute("href")).toBe("/admin/tournaments");
    expect(screen.getByText("Buat turnamen").getAttribute("aria-current")).toBe("page");
  });
});
