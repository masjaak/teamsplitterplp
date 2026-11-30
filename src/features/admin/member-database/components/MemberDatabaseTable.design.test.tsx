// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MemberRowDto } from "../types";

const harness = vi.hoisted(() => ({
  page: { results: [] as unknown[], status: "Exhausted", loadMore: vi.fn() },
}));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "admin-token" }));
vi.mock("@/lib/use-admin-mutation", () => ({ useAdminMutation: () => vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: vi.fn() }),
  usePaginatedQuery: () => harness.page,
  useQuery: () => [],
}));
import { MemberDatabaseTable } from "./MemberDatabaseTable";

function row(overrides: Partial<MemberRowDto> = {}): MemberRowDto {
  return {
    _id: "row-1",
    rowNumber: 1,
    displayName: "Member Satu",
    plpUsername: null,
    mlbbNickname: "satu",
    mlbbId: "12345678",
    role: "Mid",
    rank: null,
    city: "Bandung",
    province: "Jawa Barat",
    email: "satu@example.test",
    phone: "6281200000000",
    status: "unclaimed",
    duplicateKey: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

beforeEach(() => {
  harness.page = { results: [row()], status: "CanLoadMore", loadMore: vi.fn() };
});
afterEach(cleanup);

describe("Database member records (Pencil V01.1 mJSa0 / Yu360)", () => {
  it("labels Cari and Filter fields and lists Member, Identitas, Status and Aksi columns", () => {
    render(<MemberDatabaseTable importFilter={null} onChangeImportFilter={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: "Cari" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Filter" })).toBeTruthy();
    const table = screen.getByRole("table", { name: "Data member" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Member",
      "Identitas",
      "Status",
      "Aksi",
    ]);
    const [, first] = within(table).getAllByRole("row");
    expect(within(first).getByText("Member Satu")).toBeTruthy();
    expect(within(first).getByText(/12345678/)).toBeTruthy();
    expect(within(first).getByRole("link", { name: "6281200000000" })).toBeTruthy();
    expect(within(first).getByText("Unclaimed")).toBeTruthy();
    expect(within(first).getByRole("button", { name: "Detail Member Satu" })).toBeTruthy();
    expect(within(first).getByRole("button", { name: "Edit Member Satu" })).toBeTruthy();
  });

  it("keeps export, pagination and the export-limit guidance", () => {
    render(<MemberDatabaseTable importFilter={null} onChangeImportFilter={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Ekspor CSV/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Muat lebih banyak" }));
    expect(harness.page.loadMore).toHaveBeenCalledWith(50);
    expect(within(screen.getByRole("note")).getByText("Batas ekspor")).toBeTruthy();
  });

  it("states loading and empty explicitly", () => {
    harness.page = { results: [], status: "LoadingFirstPage", loadMore: vi.fn() };
    const view = render(<MemberDatabaseTable importFilter={null} onChangeImportFilter={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toBe("Memuat data member…");
    harness.page = { results: [], status: "Exhausted", loadMore: vi.fn() };
    view.rerender(<MemberDatabaseTable importFilter={null} onChangeImportFilter={vi.fn()} />);
    expect(screen.getByText("Belum ada data member. Upload spreadsheet di atas untuk mulai.")).toBeTruthy();
  });
});
