// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const harness = vi.hoisted(() => ({
  command: vi.fn(),
  edit: vi.fn(),
  create: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "admin-token" }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("convex/react", () => ({
  useMutation: (ref: unknown) => (args: unknown) =>
    harness.command(getFunctionName(ref as never), args),
}));
import { MerchProductList } from "./MerchProductList";
const product = {
  _id: "p1",
  slug: "jersey",
  name: "Jersey komunitas",
  category: "apparel",
  status: "available",
  isVisible: false,
  isFeatured: false,
  sortOrder: 2,
  archivedAt: null,
  hasCover: false,
  coverUrl: null,
  imageCount: 0,
} as any;
const props = () => ({
  products: [product],
  summary: undefined,
  loading: false,
  onEdit: harness.edit,
  onCreate: harness.create,
});
afterEach(cleanup);
beforeEach(() => {
  harness.command.mockReset().mockResolvedValue({ ok: true });
  harness.edit.mockReset();
  harness.create.mockReset();
});
describe("Merch QAK4M records", () => {
  it("keeps product identity and every existing management command", async () => {
    render(<MerchProductList {...props()} />);
    const table = screen.getByRole("table", { name: "Produk merch" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((x) => x.textContent),
    ).toEqual(["Produk", "Status", "Visibilitas", "Aksi"]);
    expect(within(table).getByText("/jersey")).not.toBeNull();
    fireEvent.click(within(table).getByRole("button", { name: "Edit" }));
    expect(harness.edit).toHaveBeenCalledWith("p1");
    fireEvent.click(within(table).getByRole("button", { name: "Tampilkan" }));
    await waitFor(() =>
      expect(harness.command).toHaveBeenCalledWith("merch:setVisibility", {
        adminToken: "admin-token",
        id: "p1",
        isVisible: true,
      }),
    );
    fireEvent.click(within(table).getByRole("button", { name: "Archive" }));
    await waitFor(() =>
      expect(harness.command).toHaveBeenCalledWith("merch:archiveProduct", {
        adminToken: "admin-token",
        id: "p1",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Tambah Produk" }));
    expect(harness.create).toHaveBeenCalledOnce();
  });
  it("labels existing search/status/visibility filters and retains them on readback", () => {
    const view = render(<MerchProductList {...props()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Cari produk" }), {
      target: { value: "tidak ada" },
    });
    expect(screen.getByText("Tidak Ada Hasil. Coba ubah filter atau kata kunci.")).not.toBeNull();
    view.rerender(<MerchProductList {...props()} />);
    expect((screen.getByRole("textbox", { name: "Cari produk" }) as HTMLInputElement).value).toBe(
      "tidak ada",
    );
    expect(screen.getByRole("combobox", { name: "Status" })).not.toBeNull();
    expect(screen.getByRole("combobox", { name: "Visibilitas" })).not.toBeNull();
  });
  it("keeps archived products restorable", async () => {
    render(<MerchProductList {...props()} products={[{ ...product, archivedAt: 3 }]} />);
    const table = screen.getByRole("table", { name: "Produk merch" });
    expect(within(table).queryByRole("button", { name: "Tampilkan" })).toBeNull();
    fireEvent.click(within(table).getByRole("button", { name: "Restore" }));
    await waitFor(() =>
      expect(harness.command).toHaveBeenCalledWith("merch:restoreProduct", {
        adminToken: "admin-token",
        id: "p1",
      }),
    );
  });
});
