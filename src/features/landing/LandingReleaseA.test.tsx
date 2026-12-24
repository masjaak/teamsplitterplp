// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorialReviews } from "./EditorialReviews";
import { LandingChampions } from "./LandingChampions";
import { CommunityEditorial, CommunityMap, MerchandiseEditorial } from "./LandingReleaseA";
import { buildChampionShowcaseSlide } from "@/lib/homepage-slides";
import type { DistributionPreview } from "./landingTypes";
import type { LandingShowcaseProduct } from "@/lib/use-merch";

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
    expect(
      screen
        .getByText("Ulasan pertama")
        .closest(".plp-editorial-review-story")
        ?.getAttribute("aria-hidden"),
    ).toBe("true");
    expect(screen.getByText("Roamer Rumahan")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Ulasan Member B" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(document.querySelectorAll(".plp-editorial-dots button")).toHaveLength(2);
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
  it("bounds pagination to three dots while keeping twenty reviews manually reachable", () => {
    const manyReviews = Array.from({ length: 20 }, (_, index) => ({
      displayName: `Member ${index + 1}`,
      roleLabel: "Member PLP",
      reviewText: `Ulasan ${index + 1}`,
    }));
    render(<EditorialReviews reviews={manyReviews} loading={false} />);

    expect(document.querySelectorAll(".plp-editorial-dots button")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Jeda putar ulasan" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ulasan sebelumnya" })).toBeNull();
    expect(screen.queryByText("01 / 20")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ulasan Member 3" }));
    expect(screen.getByText("Ulasan 3")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("button", { name: "Ulasan Member 3" }), {
      key: "ArrowRight",
    });
    expect(screen.getByText("Ulasan 4")).toBeTruthy();
    expect(document.querySelectorAll('.plp-editorial-dots button[aria-setsize="20"]')).toHaveLength(
      3,
    );
    expect(screen.queryByRole("button", { name: "Ulasan Member 20" })).toBeNull();
    expect(document.querySelectorAll(".plp-editorial-dots button")).toHaveLength(3);
  });
  it("handles loading, empty, single and unsafe avatar states without private queries", () => {
    const { rerender } = render(<EditorialReviews reviews={[]} loading />);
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
  it("uses the approved single initial in the 56px review avatar fallback", () => {
    render(
      <EditorialReviews
        reviews={[
          {
            displayName: "Omoiyari",
            username: "@omoiyari",
            roleLabel: "MIDLANER NGOPI",
            reviewText: "seru banget ini grup PLP.",
          },
        ]}
        loading={false}
      />,
    );
    expect(document.querySelector(".plp-editorial-avatar")?.textContent).toBe("O");
  });
  it("lets the review surface return to the selected quote's natural height", () => {
    vi.useFakeTimers();
    try {
      const longReview = { ...reviews[0], reviewText: "Long approved quote" };
      const shortReview = { ...reviews[1], reviewText: "Short approved quote" };
      const { container } = render(
        <EditorialReviews reviews={[longReview, shortReview]} loading={false} />,
      );
      const card = container.querySelector<HTMLElement>(".plp-editorial-review");
      expect(card?.style.minHeight).toBe("");
      fireEvent.click(screen.getByRole("button", { name: "Ulasan Member B" }));
      expect(container.querySelectorAll(".plp-editorial-review-story")).toHaveLength(2);
      act(() => vi.advanceTimersByTime(420));
      expect(card?.style.minHeight).toBe("");
      expect(container.querySelectorAll(".plp-editorial-review-story")).toHaveLength(1);
      expect(screen.getByText("Short approved quote")).toBeTruthy();
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });
  it("reports a failed review query separately from an empty approved collection", () => {
    render(<EditorialReviews reviews={[]} loading={false} error />);
    expect(screen.getByRole("alert").textContent).toMatch(/ulasan tidak dapat dimuat/i);
  });
  it("auto-advances with a crossfade and honors explicit stop and resume controls", () => {
    vi.useFakeTimers();
    vi.stubGlobal("IntersectionObserver", undefined);
    try {
      const { container } = render(<EditorialReviews reviews={reviews} loading={false} />);

      expect(screen.getByText("Ulasan pertama")).toBeTruthy();
      act(() => vi.advanceTimersByTime(7000));
      expect(screen.getByText("Ulasan kedua")).toBeTruthy();
      expect(container.querySelector(".plp-editorial-review-story.is-entering")).not.toBeNull();
      expect(container.querySelector(".plp-editorial-review-story.is-leaving")).not.toBeNull();
      expect(
        container.querySelector(".plp-editorial-review-story:not([aria-hidden='true']) blockquote")
          ?.textContent,
      ).toBe("Ulasan kedua");

      fireEvent.click(screen.getByRole("button", { name: "Jeda putar ulasan" }));
      act(() => vi.advanceTimersByTime(14000));
      expect(screen.getByText("Ulasan kedua")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Lanjutkan putar ulasan" }));
      act(() => vi.advanceTimersByTime(7000));
      expect(screen.getByText("Ulasan pertama")).toBeTruthy();

      fireEvent.keyDown(screen.getByRole("button", { name: "Ulasan Member A" }), {
        key: "ArrowRight",
      });
      expect(screen.getByText("Ulasan kedua")).toBeTruthy();
      expect(
        container.querySelector(".plp-editorial-review-story:not([aria-hidden='true']) blockquote")
          ?.textContent,
      ).toBe("Ulasan kedua");
      act(() => vi.advanceTimersByTime(7000));
      expect(screen.getByText("Ulasan pertama")).toBeTruthy();
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
  it("stops review rotation while the page is hidden and resumes when visible", () => {
    const originalVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");
    let visibility: DocumentVisibilityState = "visible";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
    vi.useFakeTimers();
    vi.stubGlobal("IntersectionObserver", undefined);
    try {
      render(<EditorialReviews reviews={reviews} loading={false} />);
      visibility = "hidden";
      fireEvent(document, new Event("visibilitychange"));
      act(() => vi.advanceTimersByTime(14000));
      expect(screen.getByText("Ulasan pertama")).toBeTruthy();

      visibility = "visible";
      fireEvent(document, new Event("visibilitychange"));
      act(() => vi.advanceTimersByTime(7000));
      expect(screen.getByText("Ulasan kedua")).toBeTruthy();
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
      if (originalVisibility)
        Object.defineProperty(document, "visibilityState", originalVisibility);
      else Reflect.deleteProperty(document, "visibilityState");
    }
  });
  it("keeps manual review selection but disables autoplay for reduced motion", () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
    vi.useFakeTimers();
    vi.stubGlobal("IntersectionObserver", undefined);
    try {
      render(<EditorialReviews reviews={reviews} loading={false} />);
      act(() => vi.advanceTimersByTime(14000));
      expect(screen.getByText("Ulasan pertama")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Jeda putar ulasan" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Ulasan Member B" }));
      expect(screen.getByText("Ulasan kedua")).toBeTruthy();
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: originalMatchMedia,
      });
    }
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
    const { rerender } = render(<LandingChampions slides={slides} />);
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
    expect(screen.getByRole("status").textContent).toMatch(/riwayat juara terbaru belum tersedia/i);
    expect(
      screen.getByRole("img", { name: /Push Rank RT.*Season 1/i }).getAttribute("src"),
    ).toContain("season-1-champion-push-rank-rt");
    fireEvent.click(screen.getByRole("button", { name: /Kerja Bakti Turtle/ }));
    expect(
      screen.getByRole("img", { name: /Kerja Bakti Turtle.*Season 3/i }).getAttribute("src"),
    ).toContain("season-3-champion-kerja-bakti-turtle");
    expect(screen.getByRole("heading", { name: "Kerja Bakti Turtle" })).toBeTruthy();
    expect(screen.getAllByText(/Season 3 · juara turnamen PLP/i)).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Lihat riwayat kompetisi" }).getAttribute("href")).toBe(
      "/history",
    );
  });
  it("shows an unavailable state when champion records cannot be read", () => {
    render(<LandingChampions slides={[]} unavailable />);
    const status = screen.getByRole("status");
    expect(status.textContent).toMatch(/riwayat juara tidak tersedia/i);
    expect(status.classList.contains("sr-only")).toBe(true);
  });
  it("shows a loading state while champion records are being read", () => {
    render(<LandingChampions slides={[]} loading />);
    expect(screen.getByRole("status").textContent).toMatch(/memuat riwayat juara/i);
  });
});

describe("Release A canonical content", () => {
  it("leaves neighbouring champion artwork alone until the visible one has loaded", () => {
    const { container } = render(<LandingChampions slides={[]} />);
    const preloads = () => document.querySelectorAll('link[rel="preload"][href*="champion"]');
    expect(preloads()).toHaveLength(0);
    fireEvent.load(container.querySelector(".plp-champions-artwork img")!);
    expect(preloads()).toHaveLength(1);
  });

  it("keeps the same artwork structure for the verified fallback and published champions", () => {
    const { container, rerender } = render(<LandingChampions slides={[]} />);
    expect(container.querySelector(".plp-champions-artwork picture img")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Push Rank RT/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    rerender(<LandingChampions slides={[]} loading />);
    expect(container.querySelector(".plp-champions-artwork picture img")).not.toBeNull();
  });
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
    render(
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
    const map = screen.getByRole("img", {
      name: "Peta Indonesia; titik kota ditampilkan bila data publik tersedia",
    });
    expect(map.querySelectorAll("circle")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Lihat wilayah"), { target: { value: "Jawa Barat" } });
    expect(map.querySelectorAll("circle")).toHaveLength(1);
    expect(map.textContent).toContain("Bandung");
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getAllByText(/Data belum diperbarui/)).toHaveLength(2);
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
    fireEvent.click(screen.getByRole("button", { name: "Lihat detail Official Tee" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tutup detail" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<MerchandiseEditorial products={[]} />);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });
  it("distinguishes a failed catalog read from an empty catalog", () => {
    render(<MerchandiseEditorial products={[]} unavailable />);
    expect(screen.getByRole("alert").textContent).toMatch(/katalog merch tidak dapat dimuat/i);
    expect(screen.getByRole("img").getAttribute("src")).toContain("merch-shirt-black-archive");
  });
  it("shows loading feedback while the featured product has not resolved", () => {
    render(<MerchandiseEditorial loading />);
    expect(screen.getByRole("status").textContent).toMatch(/memuat katalog merch/i);
  });
});
