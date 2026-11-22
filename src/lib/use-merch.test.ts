// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { getAllProducts, getProductBySlug, getFeaturedProduct } from "@/data/merch";

const mockUseQuery = vi.fn();
const merchBackend = vi.hoisted(() => ({ enabled: false, catalog: null as unknown }));
vi.mock("convex/react", () => ({ useQuery: (...args: unknown[]) => mockUseQuery(...args) }));
const mockTanstackQuery = vi.fn();
vi.mock("@tanstack/react-query", () => ({
  useQuery: (...args: unknown[]) => mockTanstackQuery(...args),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("./plp-supabase-dev-config", () => ({
  getSupabaseDevRoomsEnvFromVite: () => ({}),
  isSupabaseDevPublicMerchEnabled: () => merchBackend.enabled,
}));
vi.mock("./plp-supabase-public-merch", () => ({
  getSupabaseDevPublicMerchCatalog: async () => merchBackend.catalog,
  subscribeToSupabaseDevPublicMerch: () => undefined,
  SUPABASE_DEV_PUBLIC_MERCH_QUERY_KEY: ["plp", "supabase-dev", "public-merch"],
}));
vi.mock("../../convex/_generated/api", () => ({ api: { merch: { getSourceMode: "merch:getSourceMode", listPublic: "merch:listPublic", getPublicBySlug: "merch:getPublicBySlug", getFeaturedPublic: "merch:getFeaturedPublic" } } }));

beforeEach(() => {
  mockUseQuery.mockReset();
  mockTanstackQuery.mockReset().mockReturnValue({ data: undefined, error: null });
  merchBackend.enabled = false;
  merchBackend.catalog = null;
});

// Import after mocks
const { useMerchProducts, useMerchProductBySlug, useFeaturedMerchProduct, useLandingShowcase } =
  await import("./use-merch");

function setupQuery(returnValues: Record<string, unknown>) {
  mockUseQuery.mockImplementation((query: string, ...args: unknown[]) => {
    const key = String(query);
    if (key === "merch:getSourceMode") return "sourceMode" in returnValues ? returnValues.sourceMode : "static_fallback";
    if (key === "merch:listPublic") return "listPublic" in returnValues ? returnValues.listPublic : [];
    if (key === "merch:getPublicBySlug") return "getPublicBySlug" in returnValues ? returnValues.getPublicBySlug : null;
    if (key === "merch:getFeaturedPublic") return "getFeaturedPublic" in returnValues ? returnValues.getFeaturedPublic : null;
    return undefined;
  });
}

describe("useMerchProducts — state machine", () => {
  it("returns static products when source mode loads (undefined)", () => {
    setupQuery({ sourceMode: undefined });
    const { result } = renderHook(() => useMerchProducts());
    expect(result.current).toEqual(getAllProducts());
  });

  it("does not call listPublic when source mode is undefined", () => {
    setupQuery({ sourceMode: undefined });
    renderHook(() => useMerchProducts());
    const listPublicCalls = mockUseQuery.mock.calls.filter((c) => c[0] === "merch:listPublic");
    const skipArgs = listPublicCalls.map((c) => c[1]);
    expect(skipArgs).toEqual(["skip"]);
  });

  it("returns static products when source mode is static_fallback", () => {
    setupQuery({ sourceMode: "static_fallback" });
    const { result } = renderHook(() => useMerchProducts());
    expect(result.current).toEqual(getAllProducts());
  });

  it("does not call listPublic when source mode is static_fallback", () => {
    setupQuery({ sourceMode: "static_fallback" });
    renderHook(() => useMerchProducts());
    const listPublicCalls = mockUseQuery.mock.calls.filter((c) => c[0] === "merch:listPublic");
    const skipArgs = listPublicCalls.map((c) => c[1]);
    expect(skipArgs).toEqual(["skip"]);
  });

  it("returns empty array when managed products loading (undefined)", () => {
    setupQuery({ sourceMode: "managed", listPublic: undefined });
    const { result } = renderHook(() => useMerchProducts());
    expect(result.current).toEqual([]);
  });

  it("never mixes static and managed products in managed mode", () => {
    setupQuery({ sourceMode: "managed", listPublic: [] });
    const { result } = renderHook(() => useMerchProducts());
    expect(result.current).toEqual([]);
  });

  it("returns managed products when available", () => {
    setupQuery({ sourceMode: "managed", listPublic: [{ slug: "test", name: "Test", images: [] }] });
    const { result } = renderHook(() => useMerchProducts());
    expect(result.current.length).toBe(1);
    expect(result.current[0].slug).toBe("test");
    expect(result.current[0].name).toBe("Test");
  });

  it("does not fall back to static when managed catalog is empty", () => {
    setupQuery({ sourceMode: "managed", listPublic: [] });
    const { result } = renderHook(() => useMerchProducts());
    expect(result.current).toEqual([]);
  });

  it("calls listPublic with {} (not skip) when source mode is managed", () => {
    setupQuery({ sourceMode: "managed", listPublic: [] });
    renderHook(() => useMerchProducts());
    const listPublicCalls = mockUseQuery.mock.calls.filter((c) => c[0] === "merch:listPublic");
    expect(listPublicCalls.length).toBeGreaterThan(0);
    expect(listPublicCalls[0][1]).not.toBe("skip");
  });
});

describe("useMerchProductBySlug — state machine", () => {
  const STATIC_SLUG = "jersey-plp";
  const MANAGED_ONLY_SLUG = "managed-only-item";
  const INVALID_SLUG = "nonexistent";

  it("returns static product immediately without waiting for managed query", () => {
    setupQuery({ sourceMode: undefined });
    const { result } = renderHook(() => useMerchProductBySlug(STATIC_SLUG));
    expect(result.current).toEqual(getProductBySlug(STATIC_SLUG));
  });

  it("does not call getPublicBySlug when source mode is undefined", () => {
    setupQuery({ sourceMode: undefined });
    renderHook(() => useMerchProductBySlug(STATIC_SLUG));
    const slugCalls = mockUseQuery.mock.calls.filter((c) => c[0] === "merch:getPublicBySlug");
    expect(slugCalls.every((c) => c[1] === "skip")).toBe(true);
  });

  it("returns undefined for managed-only slug when source mode is unknown", () => {
    setupQuery({ sourceMode: undefined });
    const { result } = renderHook(() => useMerchProductBySlug(MANAGED_ONLY_SLUG));
    expect(result.current).toBeUndefined();
  });

  it("returns static product in static_fallback mode", () => {
    setupQuery({ sourceMode: "static_fallback" });
    const { result } = renderHook(() => useMerchProductBySlug(STATIC_SLUG));
    expect(result.current).toEqual(getProductBySlug(STATIC_SLUG));
  });

  it("returns null for invalid slug in static mode", () => {
    setupQuery({ sourceMode: "static_fallback" });
    const { result } = renderHook(() => useMerchProductBySlug(INVALID_SLUG));
    expect(result.current).toBeNull();
  });

  it("returns undefined for managed-only slug when managed data is loading", () => {
    setupQuery({ sourceMode: "managed", getPublicBySlug: undefined });
    const { result } = renderHook(() => useMerchProductBySlug(MANAGED_ONLY_SLUG));
    expect(result.current).toBeUndefined();
  });

  it("returns null for managed-only slug when managed query says not found", () => {
    setupQuery({ sourceMode: "managed", getPublicBySlug: null });
    const { result } = renderHook(() => useMerchProductBySlug(MANAGED_ONLY_SLUG));
    expect(result.current).toBeNull();
  });

  it("returns managed product when available in managed mode", () => {
    setupQuery({ sourceMode: "managed", getPublicBySlug: { slug: MANAGED_ONLY_SLUG, name: "Managed Item", images: [] } });
    const { result } = renderHook(() => useMerchProductBySlug(MANAGED_ONLY_SLUG));
    expect(result.current?.slug).toBe(MANAGED_ONLY_SLUG);
  });

  it("calls getPublicBySlug with slug arg (not skip) when source mode is managed", () => {
    setupQuery({ sourceMode: "managed", getPublicBySlug: undefined });
    renderHook(() => useMerchProductBySlug("test-slug"));
    const slugCalls = mockUseQuery.mock.calls.filter((c) => c[0] === "merch:getPublicBySlug");
    expect(slugCalls.length).toBeGreaterThan(0);
    expect(slugCalls[0][1]).toEqual({ slug: "test-slug" });
  });

  it("skips getPublicBySlug in static mode", () => {
    setupQuery({ sourceMode: "static_fallback" });
    renderHook(() => useMerchProductBySlug(STATIC_SLUG));
    const slugCalls = mockUseQuery.mock.calls.filter((c) => c[0] === "merch:getPublicBySlug");
    expect(slugCalls.every((c) => c[1] === "skip")).toBe(true);
  });
});

describe("useFeaturedMerchProduct — state machine", () => {
  it("returns static featured when source mode is loading", () => {
    setupQuery({ sourceMode: undefined });
    const { result } = renderHook(() => useFeaturedMerchProduct());
    expect(result.current).toEqual(getFeaturedProduct());
  });

  it("does not call getFeaturedPublic when source mode is undefined", () => {
    setupQuery({ sourceMode: undefined });
    renderHook(() => useFeaturedMerchProduct());
    const featuredCalls = mockUseQuery.mock.calls.filter((c) => c[0] === "merch:getFeaturedPublic");
    expect(featuredCalls.every((c) => c[1] === "skip")).toBe(true);
  });

  it("returns static featured in static_fallback mode", () => {
    setupQuery({ sourceMode: "static_fallback" });
    const { result } = renderHook(() => useFeaturedMerchProduct());
    expect(result.current).toEqual(getFeaturedProduct());
  });

  it("returns undefined when managed featured is loading", () => {
    setupQuery({ sourceMode: "managed", getFeaturedPublic: undefined });
    const { result } = renderHook(() => useFeaturedMerchProduct());
    expect(result.current).toBeUndefined();
  });

  it("returns null when no featured product in managed mode", () => {
    setupQuery({ sourceMode: "managed", getFeaturedPublic: null });
    const { result } = renderHook(() => useFeaturedMerchProduct());
    expect(result.current).toBeNull();
  });

  it("returns managed featured product when available", () => {
    setupQuery({ sourceMode: "managed", getFeaturedPublic: { slug: "featured-item", name: "Featured", images: [] } });
    const { result } = renderHook(() => useFeaturedMerchProduct());
    expect(result.current?.slug).toBe("featured-item");
  });

  it("skips getFeaturedPublic in static mode", () => {
    setupQuery({ sourceMode: "static_fallback" });
    renderHook(() => useFeaturedMerchProduct());
    const featuredCalls = mockUseQuery.mock.calls.filter((c) => c[0] === "merch:getFeaturedPublic");
    expect(featuredCalls.every((c) => c[1] === "skip")).toBe(true);
  });
});

describe("Mode switching — query skipping", () => {
  it("all managed queries are skipped when source mode is static_fallback", () => {
    setupQuery({ sourceMode: "static_fallback" });
    renderHook(() => useMerchProducts());
    renderHook(() => useMerchProductBySlug("test"));
    renderHook(() => useFeaturedMerchProduct());

    const managedQueries = mockUseQuery.mock.calls.filter(
      (c) => c[0] !== "merch:getSourceMode",
    );
    expect(managedQueries.length).toBeGreaterThan(0);
    for (const [, args] of managedQueries) {
      expect(args).toBe("skip");
    }
  });

  it("managed queries use real args (not skip) when source mode is managed", () => {
    setupQuery({ sourceMode: "managed", listPublic: [], getPublicBySlug: null, getFeaturedPublic: null });
    renderHook(() => useMerchProducts());
    renderHook(() => useMerchProductBySlug("test-slug"));
    renderHook(() => useFeaturedMerchProduct());

    const managedQueries = mockUseQuery.mock.calls.filter(
      (c) => c[0] !== "merch:getSourceMode",
    );
    for (const [, args] of managedQueries) {
      expect(args).not.toBe("skip");
    }
  });
});

describe("Supabase DEV catalog selection", () => {
  it("uses the typed Supabase catalog and skips Convex catalog reads when enabled", () => {
    merchBackend.enabled = true;
    merchBackend.catalog = {
      sourceMode: "managed",
      products: [{ id: "managed-only", slug: "managed-only", name: "Managed only", images: [] }],
      featuredProduct: null,
      landingShowcase: [],
      settings: { sourceMode: "managed", landingAutoplayEnabled: false, landingAutoplayIntervalMs: 4200 },
    };
    setupQuery({ sourceMode: undefined });
    mockTanstackQuery.mockReturnValue({ data: merchBackend.catalog, error: null });

    const { result } = renderHook(() => useMerchProducts());
    expect(result.current.map((product) => product.slug)).toEqual(["managed-only"]);
    expect(mockUseQuery.mock.calls.some(([query, args]) => query === "merch:listPublic" && args !== "skip")).toBe(false);
  });

  it("serves detail, featured, and landing showcase reads from the same Supabase catalog", () => {
    merchBackend.enabled = true;
    merchBackend.catalog = {
      sourceMode: "managed",
      products: [{ id: "managed-only", slug: "managed-only", name: "Managed only", images: [] }],
      featuredProduct: { id: "managed-only", slug: "managed-only", name: "Managed only", images: [] },
      landingShowcase: [{ slug: "managed-only", name: "Managed only", category: "apparel" }],
      settings: { sourceMode: "managed", landingAutoplayEnabled: false, landingAutoplayIntervalMs: 4200 },
    };
    setupQuery({ sourceMode: undefined });
    mockTanstackQuery.mockReturnValue({ data: merchBackend.catalog, error: null });

    expect(renderHook(() => useMerchProductBySlug("managed-only")).result.current?.slug).toBe("managed-only");
    expect(renderHook(() => useFeaturedMerchProduct()).result.current?.slug).toBe("managed-only");
    expect(renderHook(() => useLandingShowcase()).result.current.products?.[0].slug).toBe("managed-only");
    expect(mockUseQuery.mock.calls.every(([, args]) => args === "skip")).toBe(true);
  });
});
