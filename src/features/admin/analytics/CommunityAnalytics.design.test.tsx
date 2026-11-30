// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const publish = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "admin-token" }));
vi.mock("convex/react", () => ({
  useQuery: (ref: unknown) =>
    getFunctionName(ref as never) === "distributionSnapshots:listAdmin" ? [] : undefined,
}));
vi.mock("@/lib/distribution-snapshots", () => ({
  generateSnapshot: vi.fn(),
  publishGeneratedSnapshot: publish,
  archiveSnapshot: vi.fn(),
  rowToSnapshot: (row: unknown) => row,
}));
import { CommunityAnalytics } from "./CommunityAnalytics";
afterEach(cleanup);

describe("Analytics DUfiZ", () => {
  it("splits live census and dataset records into tabs", () => {
    render(<CommunityAnalytics />);
    expect(screen.getByRole("heading", { name: "Analytics" })).not.toBeNull();
    expect(screen.getByRole("tab", { name: "Census langsung" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(screen.queryByRole("table", { name: "Dataset census" })).toBeNull();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Datasets" }));
    const table = screen.getByRole("table", { name: "Dataset census" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Dataset", "Status", "Publikasi"]);
    expect(screen.getByRole("note").textContent).toContain("Generate ulang sebelum publish");
  });
});
