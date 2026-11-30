// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin-auth", () => ({
  ADMIN_ACCESS_CHANGED_EVENT: "x",
  getCurrentAdminAccess: async () => ({ role: "superadmin", status: "active", permissions: [] }),
  getCurrentAdmin: async () => ({ username: "owner", label: "Owner contoh" }),
  listAdminAccess: async () => [
    {
      adminId: "a1",
      accessId: "x1",
      username: "contoh",
      label: "Admin contoh",
      role: "admin",
      status: "active",
      permissions: [],
    },
  ],
  listAdminInvites: async () => [],
}));
import { AdminManagementPage } from "./AdminManagementPage";
afterEach(cleanup);

describe("Kelola admin p8etf", () => {
  it("shows one section per tab with admin records and their commands", async () => {
    render(<AdminManagementPage />);
    expect(screen.getByRole("heading", { name: "Kelola admin" })).not.toBeNull();
    expect(await screen.findByRole("button", { name: "Simpan Profil" })).not.toBeNull();
    expect(screen.getByRole("note").textContent).toContain("Khusus Superadmin");
    expect(screen.queryByRole("table", { name: "Akun admin" })).toBeNull();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Hak akses" }));
    const table = await screen.findByRole("table", { name: "Akun admin" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Akun", "Akses", "Status", "Aksi"]);
    fireEvent.click(within(table).getByRole("button", { name: "Kelola" }));
    expect(screen.getByRole("button", { name: "Beri Akses" })).not.toBeNull();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Undangan" }));
    expect(screen.getByRole("button", { name: "Generate PIN Undangan" })).not.toBeNull();
  });
});
