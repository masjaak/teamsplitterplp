// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const harness = vi.hoisted(() => ({
  configured: false,
  query: vi.fn(),
  record: vi.fn(),
  sheets: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({
  getAdminToken: () => "admin-token",
  logoutAdmin: vi.fn(),
}));
vi.mock("@/lib/use-admin-mutation", () => ({
  useAdminMutation: () => harness.record,
}));
vi.mock("convex/react", () => ({
  useQuery: (ref: unknown) => {
    const name = getFunctionName(ref as never);
    if (name === "backups:getBackupCounts") return { verifiedProfileCount: 12, signed_users: 20 };
    if (name === "backups:listBackupExports") return [];
    if (name === "sheetsBackup:getGoogleSheetsBackupStatus")
      return { configured: harness.configured };
    throw new Error(name);
  },
  useConvex: () => ({
    query: (ref: unknown, args: unknown) => harness.query(getFunctionName(ref as never), args),
  }),
  useAction: () => harness.sheets,
}));
import { BackupCenterPage } from "./BackupCenterPage";
afterEach(cleanup);
beforeEach(() => {
  harness.configured = false;
  harness.query.mockReset().mockResolvedValue({ rows: [], total: 0, capped: false });
  harness.record.mockReset();
  harness.sheets.mockReset().mockResolvedValue({ ok: true, sheetTitle: "Snapshot", rowCount: 2 });
});
describe("Backup QHDZN dataset records", () => {
  it("renders Dataset Format Sumber with the full existing grouped dataset catalog", () => {
    render(<BackupCenterPage />);
    expect(screen.getByRole("heading", { name: "Backup Center" })).not.toBeNull();
    const table = screen.getByRole("table", {
      name: "Dataset Members & Accounts",
    });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((x) => x.textContent),
    ).toEqual(["Dataset", "Format", "Sumber", "Aksi"]);
    expect(within(table).getAllByRole("row")).toHaveLength(7);
    for (const name of ["Community & Competition", "Governance & Audit", "Communication"])
      expect(screen.getByRole("table", { name: `Dataset ${name}` })).not.toBeNull();
    expect(within(table).getAllByText("Database PLP")).toHaveLength(6);
    expect(
      screen.getByText(
        "Export ini berisi data profil dan domisili member. Simpan dengan aman dan jangan dibagikan tanpa izin.",
      ),
    ).not.toBeNull();
  });
  it("routes CSV through the existing safe export query and only offers configured Sheets", async () => {
    const view = render(<BackupCenterPage />);
    const table = screen.getByRole("table", {
      name: "Dataset Members & Accounts",
    });
    fireEvent.click(within(table).getByRole("button", { name: "Export Signed Users CSV" }));
    await waitFor(() =>
      expect(harness.query).toHaveBeenCalledWith("backups:exportSignedUsersBackup", {
        adminToken: "admin-token",
      }),
    );
    expect(within(table).queryByRole("button", { name: "Sheets" })).toBeNull();
    harness.configured = true;
    view.rerender(<BackupCenterPage />);
    const first = within(table).getAllByRole("row")[1];
    fireEvent.click(within(first).getByRole("button", { name: "Sheets" }));
    await waitFor(() =>
      expect(harness.sheets).toHaveBeenCalledWith({
        backupType: "verified_member_profiles",
      }),
    );
  });
});
