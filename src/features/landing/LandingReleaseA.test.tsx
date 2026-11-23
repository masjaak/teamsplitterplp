// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorialReviews } from "./EditorialReviews";
import { LandingChampions } from "./LandingChampions";
import { CommunityEditorial, CommunityMap, MerchandiseEditorial } from "./LandingReleaseA";
import { buildChampionShowcaseSlide } from "@/lib/homepage-slides";
import type { DistributionPreview } from "./landingTypes";
import type { LandingShowcaseProduct } from "@/lib/use-merch";

vi.mock("@/components/distribution-map/DistributionMap", () => ({
  DistributionMap: ({ data }: { data: Array<{ city: string }> }) => (
    <div aria-label="Geographic map">{data.map((city) => city.city).join(", ")}</div>
  ),
}));
afterEach(cleanup);
vi.mock("@/lib/use-merch", () => ({
  useMerchProductBySlug: () => ({ slug: "official", name: "Official Tee", images: [] }),
}));
vi.mock("@/features/merch/MerchQuickViewModal", () => ({
  MerchQuickViewModal: ({
    open,
    onOpenChange,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
  }) =>
    open ? (
      <div role="dialog">
        <button onClick={() => onOpenChange(false)}>Tutup detail</button>
      </div>
    ) : null,
}));

const reviews = [
  {
    displayName: "Member A",
    roleLabel: "Member PLP",
    reviewText: "Ulasan pertama",
    avatarUrl: "https://example.com/a.webp",
  },
  { displayName: "Member B", roleLabel: "Roamer Rumahan", reviewText: "Ulasan kedua" },
];

// States: empty/loading -> first eligible record; choose valid -> selected;
// removed selected -> first; image error -> initials; changed image -> retry.
// Invalid/unpublished records never enter selectors. No timer or scroll effects.
describe("Release A editorial selection states", () => {
  it("synchronizes review quote, identity, photo fallback and dynamic pagination", () => {
    const { rerender } = render(<EditorialReviews reviews={reviews} loading={false} />);
    expect(screen.getByRole("img", { name: "Foto Member A" }).getAttribute("src")).toBe(
      reviews[0].avatarUrl,
    );
    fireEvent.error(screen.getByRole("img", { name: "Foto Member A" }));
    expect(screen.getByLabelText("Avatar Member A")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ulasan Member B" }));
    expect(screen.getByText("Ulasan kedua")).toBeTruthy();
    expect(screen.queryByText("Ulasan pertama")).toBeNull();
    expect(screen.getByText("Roamer Rumahan")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Ulasan Member B" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getAllByRole("button")).toHaveLength(2);
    rerender(
      <EditorialReviews
        reviews={[{ ...reviews[0], avatarUrl: "https://example.com/new.webp" }]}
        loading={false}
      />,
    );
    expect(screen.getByRole("img", { name: "Foto Member A" }).getAttribute("src")).toContain(
      "new.webp",
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
  it("handles loading, empty, single and unsafe avatar states without private queries", () => {
    const { rerender, container } = render(<EditorialReviews reviews={[]} loading />);
    expect(screen.getByRole("status")).toBeTruthy();
    rerender(<EditorialReviews reviews={[]} loading={false} />);
    expect(screen.getByRole("status").textContent).toMatch(/ulasan member akan tampil/i);
    rerender(
      <EditorialReviews
        reviews={[{ ...reviews[0], avatarUrl: "javascript:alert(1)" }]}
        loading={false}
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByLabelText("Avatar Member A")).toBeTruthy();
  });
  it("reports a failed review query separately from an empty approved collection", () => {
    render(<EditorialReviews reviews={[]} loading={false} error />);
    expect(screen.getByRole("alert").textContent).toMatch(/ulasan tidak dapat dimuat/i);
  });
  it("filters draft and incomplete champions and selects artwork and verified metadata together", () => {
    const slides = [0, 1, 2].map((i) =>
      buildChampionShowcaseSlide({
        id: String(i),
        championTeamName: `Team ${i}`,
        title: "Champion",
        seasonLabel: `Season ${i}`,
        imageUrl: `/winner-${i}.webp`,
        isActive: i !== 2,
      }),
    );
    const { rerender, container } = render(<LandingChampions slides={slides} />);
    expect(screen.queryByRole("button", { name: /Team 2/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Team 1/ }));
    expect(screen.getByRole("heading", { name: "Team 1" })).toBeTruthy();
    expect(screen.getByRole("img").getAttribute("src")).toBe("/winner-1.webp");
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByRole("status")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Team 0/ }));
    expect(screen.getByRole("img").getAttribute("src")).toBe("/winner-0.webp");
    expect(screen.getByRole("link", { name: "Lihat riwayat kompetisi" }).getAttribute("href")).toBe(
      "/history",
    );
    rerender(<LandingChampions slides={[]} />);
    expect(container.childElementCount).toBe(0);
  });
  it("shows an unavailable state when champion records cannot be read", () => {
    render(<LandingChampions slides={[]} unavailable />);
    expect(screen.getByRole("status").textContent).toMatch(/data showcase terbaru belum tersedia/i);
  });
  it("shows a loading state while champion records are being read", () => {
    render(<LandingChampions slides={[]} loading />);
    expect(screen.getByRole("status").textContent).toMatch(/memuat riwayat juara/i);
  });
});

describe("Release A canonical content", () => {
  it("uses the approved community artwork and destination once", () => {
    render(<CommunityEditorial />);
    expect(screen.getByRole("heading").textContent).toContain("MAIN BARENG.");
    expect(screen.getByRole("img").getAttribute("src")).toContain("ngobrol.webp");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/about");
  });
  it("filters the existing geographic data and counts without exposing members", async () => {
    const preview: DistributionPreview = {
      totalMembers: 5,
      totalCities: 2,
      totalProvinces: 2,
      cities: [
        {
          city: "Bandung",
          province: "Jawa Barat",
          count: 3,
          lat: -6.9,
          lng: 107.6,
          members: ["PRIVATE MEMBER"],
          resolved: true,
        },
        {
          city: "Semarang",
          province: "Jawa Tengah",
          count: 2,
          lat: -6.9,
          lng: 110.4,
          members: [],
          resolved: true,
        },
      ],
    };
    const { container } = render(
      <CommunityMap
        preview={preview}
        loading={false}
        snapshot={{
          uploadedAt: 1791504000000,
          generatedAt: 1791504000000,
          freshnessStatus: "outdated",
        }}
      />,
    );
    expect(await screen.findByRole("img", { name: /peta indonesia/i })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Lihat wilayah"), { target: { value: "Jawa Barat" } });
    expect(screen.getByRole("img", { name: /peta indonesia/i }).querySelectorAll("circle")).toHaveLength(1);
    expect(screen.getByText("3")).toBeTruthy();
    expect(container.textContent).toContain("Data belum diperbarui.");
    expect(document.body.textContent).not.toContain("PRIVATE MEMBER");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/distribution-map");
  });
  it("keeps empty and loading map states honest", () => {
    const preview = { totalMembers: null, totalCities: null, totalProvinces: null, cities: [] };
    const { rerender } = render(<CommunityMap preview={preview} loading />);
    expect(screen.getByRole("status").textContent).toContain("Memuat");
    rerender(<CommunityMap preview={preview} loading={false} />);
    expect(screen.getByRole("status").textContent).toContain("belum tersedia");
  });
  it("distinguishes a failed map read from a published empty dataset", () => {
    const preview = { totalMembers: null, totalCities: null, totalProvinces: null, cities: [] };
    render(<CommunityMap preview={preview} loading={false} unavailable />);
    expect(screen.getByRole("status").textContent).toMatch(/sebaran belum dapat dimuat/i);
  });
  it("selects only canonical product images and synchronizes the caption", () => {
    const product: LandingShowcaseProduct = {
      slug: "official",
      name: "Official Tee",
      category: "apparel",
      categoryLabel: "Apparel",
      status: "available",
      shortDescription: "Kaos resmi PLP",
      priceLabel: null,
      isFeatured: true,
      landingSortOrder: 1,
      coverUrl: "/black.webp",
      coverAlt: "Kaos hitam",
      images: [
        { src: "/black.webp", alt: "Kaos hitam" },
        { src: "/white.webp", alt: "Kaos putih" },
      ],
    };
    const { rerender } = render(<MerchandiseEditorial products={[product]} />);
    fireEvent.click(screen.getByRole("button", { name: "Kaos putih" }));
    expect(screen.getByRole("img").getAttribute("src")).toBe("/white.webp");
    expect(screen.getByText("Official Tee / Kaos putih")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/merch");
    fireEvent.click(screen.getByRole("button", { name: /Lihat detail Official Tee/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tutup detail" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<MerchandiseEditorial products={[]} />);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });
  it("uses the approved archive presentation when the catalog is unavailable", () => {
    render(<MerchandiseEditorial products={[]} unavailable />);
    expect(screen.getByRole("img").getAttribute("src")).toContain("merch-shirt-black-archive.webp");
    expect(screen.getByText(/Arsip kaos PLP/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("shows loading feedback while the featured product has not resolved", () => {
    render(<MerchandiseEditorial loading />);
    expect(screen.getByRole("status").textContent).toMatch(/memuat katalog merch/i);
  });
});
