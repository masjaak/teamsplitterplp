// @vitest-environment happy-dom
import type { ComponentType, ReactNode } from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mutationMocks = vi.hoisted(() => ({
  createMemberImport: vi.fn(),
  addMemberImportRows: vi.fn(),
  finalizeMemberImport: vi.fn(),
  markMemberImportFailed: vi.fn(),
  fallback: vi.fn(),
}));

vi.mock("@/components/admin/AdminNav", () => ({ AdminShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/admin/AdminLoginGate", () => ({ AdminLoginGate: () => null }));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "admin-token", logoutAdmin: vi.fn() }));
vi.mock("@/lib/use-admin-mutation", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useAdminMutation: (reference: unknown) => {
      const name = getFunctionName(reference as never).split(":").at(-1) ?? "";
      return mutationMocks[name as keyof typeof mutationMocks] ?? mutationMocks.fallback;
    },
  };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("xlsx", () => ({
  read: () => ({ SheetNames: ["Members"], Sheets: { Members: {} } }),
  utils: { sheet_to_json: () => [["Nama", "Email"], ["Member PLP", "member@example.test"]] },
}));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: vi.fn() }),
  usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: vi.fn() }),
  useQuery: (reference: unknown) => {
    const name = getFunctionName(reference as never);
    if (name.endsWith(":getMemberDatabaseStats")) return {};
    if (name.endsWith(":listMemberDatabaseRows")) return { rows: [], total: 0 };
    return [];
  },
}));

import { Route } from "@/routes/admin_.database-member";
const Page = Route.options.component as ComponentType;
afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  mutationMocks.createMemberImport.mockResolvedValue("import-id");
  mutationMocks.addMemberImportRows.mockResolvedValue({ inserted: 1 });
  mutationMocks.finalizeMemberImport.mockResolvedValue({ ok: true });
  mutationMocks.markMemberImportFailed.mockResolvedValue({ status: "failed" });
});

describe("Database Member persistent import workflow", () => {
  it("keeps parsed mapping and preview across conditional tab mounts", async () => {
    const view = render(<Page />);
    const file = new File(["fixture"], "members.csv", { type: "text/csv" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(8) });
    fireEvent.change(view.container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(view.getByText("Mapping Kolom")).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Preview Data" }));
    expect(view.getByText("Preview (1 dari 1 baris)", { exact: false })).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Import History" }));
    expect(view.queryByText("Mapping Kolom")).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Data Member" }));
    expect(view.getByText("members.csv")).toBeTruthy();
    expect(view.getByText("Preview (1 dari 1 baris)", { exact: false })).toBeTruthy();
    expect(view.getByRole("button", { name: "Import ke Database Member (1)" })).toBeTruthy();
  });

  it("marks a persisted import failed when a chunk write fails", async () => {
    mutationMocks.addMemberImportRows.mockRejectedValueOnce(new Error("Chunk write failed."));
    const view = render(<Page />);
    const file = new File(["fixture"], "members.csv", { type: "text/csv" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(8) });
    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [file] },
    });
    await waitFor(() => expect(view.getByText("Mapping Kolom")).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Preview Data" }));
    fireEvent.click(view.getByRole("button", { name: "Import ke Database Member (1)" }));

    await waitFor(() => expect(mutationMocks.markMemberImportFailed).toHaveBeenCalledWith(
      expect.objectContaining({ importId: "import-id", errorMessage: expect.any(String) }),
    ));
    await waitFor(() => expect(view.getByText("Upload Excel/CSV")).toBeTruthy());
  });

  it("reconciles a lost finalize response against the persisted imported state", async () => {
    mutationMocks.finalizeMemberImport.mockRejectedValueOnce(new Error("Response timed out."));
    mutationMocks.markMemberImportFailed.mockResolvedValueOnce({ status: "imported" });
    const view = render(<Page />);
    const file = new File(["fixture"], "members.csv", { type: "text/csv" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(8) });
    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [file] },
    });
    await waitFor(() => expect(view.getByText("Mapping Kolom")).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Preview Data" }));
    fireEvent.click(view.getByRole("button", { name: "Import ke Database Member (1)" }));

    await waitFor(() => expect(mutationMocks.markMemberImportFailed).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(view.getByText("Import selesai")).toBeTruthy());
  });
});
