// @vitest-environment happy-dom
import type { ComponentType, ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  product: null as Record<string, unknown> | null,
  products: [] as Array<Record<string, unknown>>,
  create: vi.fn(), update: vi.fn(), command: vi.fn(), navigate: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "merch-admin-token" }));
vi.mock("@/components/admin/AdminNav", () => ({ AdminShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/admin/AdminLoginGate", () => ({ AdminLoginGate: () => null }));
vi.mock("@tanstack/react-router", async importOriginal => ({
  ...await importOriginal<typeof import("@tanstack/react-router")>(),
  useNavigate: () => harness.navigate,
}));
vi.mock("convex/react", () => ({
  useQuery: (reference: unknown, args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference as never);
    if (name.endsWith(":listAdmin")) return harness.products;
    if (name.endsWith(":getCatalogSummary")) return { total: harness.products.length, visible: 0, comingSoon: 0, noCover: 1 };
    if (name.endsWith(":getAdminById") || name.endsWith(":getProductWithImages")) return harness.product;
    if (name.endsWith(":getAdminSettings")) return { sourceMode: "static_fallback", orderingMode: "disabled" };
    if (name.endsWith(":getOrderingReadiness")) return { ready: false, issues: ["Katalog belum dalam mode managed."] };
    if (name.endsWith(":getVariantsByProduct")) return [];
    if (name.endsWith(":getAdminPreview")) return undefined;
    throw new Error(`Unexpected query ${name}`);
  },
  useMutation: (reference: unknown) => {
    const name = getFunctionName(reference as never);
    if (name.endsWith(":createProduct")) return harness.create;
    if (name.endsWith(":updateProduct")) return harness.update;
    return harness.command;
  },
}));

// Keep the route-mounted acceptance tests identical across feature extraction.
import { Route } from "@/routes/admin_.merch";
const Page = Route.options.component as ComponentType;

function product() {
  return {
    _id: "merch-1", name: "Saved Jersey", slug: "saved-jersey", category: "apparel", status: "available",
    shortDescription: "Saved copy", description: null, story: null, priceAmount: 175000, priceLabel: null,
    sizeLabels: ["L"], sizeGuideText: null, materials: null, careInstructions: null, productionNote: null,
    isVisible: false, isFeatured: false, sortOrder: 0, archivedAt: null, images: [], imageCount: 0,
    hasCover: false, coverUrl: null, showOnLanding: false, landingSortOrder: null, createdAt: 1, updatedAt: 1,
  };
}
function field(label: string): HTMLInputElement {
  const input = screen.getByText(label, { selector: "label", exact: false }).parentElement?.querySelector("input");
  if (!input) throw new Error(`Missing input ${label}`);
  return input;
}
afterEach(cleanup);
beforeEach(() => {
  harness.product = product(); harness.products = [product()];
  harness.create.mockReset().mockImplementation(async payload => {
    // Model getAdminById readback defaults, rather than echoing omitted wire fields.
    harness.product = {
      ...product(), ...Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined)),
      shortDescription: payload.shortDescription ?? "", sizeLabels: payload.sizeLabels ?? [],
      priceAmount: payload.priceAmount ?? null, _id: "created-merch",
    };
    return { _id: "created-merch", slug: payload.slug };
  });
  harness.update.mockReset().mockResolvedValue({ ok: true });
  harness.command.mockReset(); harness.navigate.mockReset();
});

describe("Merch editor and list lifetimes", () => {
  it("keeps the editor draft across conditional Detail Media Preview and Variant workflows", async () => {
    render(<Page />);
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Edit" }));
    await waitFor(() => expect(field("Nama Produk").value).toBe("Saved Jersey"));
    fireEvent.change(field("Nama Produk"), { target: { value: "Unsaved Jersey" } });
    for (const tab of ["Media", "Preview", "Varian & Harga", "Detail"]) {
      fireEvent.click(screen.getByRole("button", { name: tab }));
    }
    expect(field("Nama Produk").value).toBe("Unsaved Jersey");
    expect(screen.getByText("Ada perubahan yang belum disimpan")).not.toBeNull();
    expect(harness.update).not.toHaveBeenCalled();
    expect(harness.command).not.toHaveBeenCalled();
  });

  it("retains a failed draft and sends the existing explicit field whitelist", async () => {
    harness.update.mockRejectedValue({ data: "Produk yang sudah diarsipkan tidak bisa diedit." });
    render(<Page />);
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Edit" }));
    await waitFor(() => expect(field("Nama Produk").value).toBe("Saved Jersey"));
    fireEvent.change(field("Nama Produk"), { target: { value: "  Unsaved Jersey  " } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));
    await waitFor(() => expect(screen.getByText("Produk yang sudah diarsipkan tidak bisa diedit.")).not.toBeNull());
    expect(field("Nama Produk").value).toBe("  Unsaved Jersey  ");
    expect(screen.getByText("Ada perubahan yang belum disimpan")).not.toBeNull();
    const payload = harness.update.mock.calls[0][0];
    expect(payload).toMatchObject({ adminToken: "merch-admin-token", id: "merch-1", name: "Unsaved Jersey", slug: "saved-jersey" });
    for (const key of ["archivedAt", "images", "createdAt", "updatedAt", "_id"]) expect(payload).not.toHaveProperty(key);
  });

  it("changes a new product to its created identity without resetting mounted editor feedback", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Tambah Produk" }));
    fireEvent.change(field("Nama Produk"), { target: { value: "New Jersey" } });
    fireEvent.change(field("Slug"), { target: { value: "new-jersey" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Edit Produk" })).not.toBeNull());
    expect(screen.getByText("Disimpan")).not.toBeNull();
    expect(field("Nama Produk").value).toBe("New Jersey");
    expect(screen.queryByText("Ada perubahan yang belum disimpan")).toBeNull();
    expect(harness.create).toHaveBeenCalledTimes(1);
    fireEvent.change(field("Nama Produk"), { target: { value: "Updated New Jersey" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));
    await waitFor(() => expect(harness.update).toHaveBeenCalledWith(expect.objectContaining({ id: "created-merch", name: "Updated New Jersey" })));
  });

  it("keeps unsaved typing when the product is refetched", () => {
    const view = render(<Page />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Edit/ })[0]);
    fireEvent.change(field("Nama Produk"), { target: { value: "Belum disimpan" } });
    harness.product = { ...product(), imageCount: 1, updatedAt: 2 };
    view.rerender(<Page />);
    expect(field("Nama Produk").value).toBe("Belum disimpan");
  });

  it("retains list search on readback and resets it when the list workflow remounts", () => {
    const view = render(<Page />);
    fireEvent.change(screen.getByPlaceholderText("Cari produk..."), { target: { value: "Saved" } });
    harness.products = [{ ...product(), updatedAt: 2 }];
    view.rerender(<Page />);
    expect((screen.getByPlaceholderText("Cari produk...") as HTMLInputElement).value).toBe("Saved");
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Edit" }));
    const back = view.container.querySelector("button:has(svg.lucide-chevron-left)");
    if (!back) throw new Error("Missing editor back control");
    fireEvent.click(back);
    expect((screen.getByPlaceholderText("Cari produk...") as HTMLInputElement).value).toBe("");
  });
});
