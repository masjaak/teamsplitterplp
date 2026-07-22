// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { useMerchCart } from "./use-merch-cart";

const STORAGE_KEY = "plp_merch_cart_v1";
const MOCK_SLUG = "plp-horror-story-tee";
const MOCK_NAME = "PLP Horror Story Tee";
const MOCK_COVER = "/merch/placeholder-kaos.svg";
const MOCK_COVER_ALT = "Kaos tampak depan";
const MOCK_PRICE = 149000;

function makeItem(overrides: Record<string, unknown> = {}) {
  return {
    cartKey: "plp-horror-story-tee::M",
    slug: MOCK_SLUG,
    name: MOCK_NAME,
    coverUrl: MOCK_COVER,
    coverAlt: MOCK_COVER_ALT,
    selectedSize: "M",
    quantity: 1,
    unitPriceAmount: MOCK_PRICE,
    addedAt: Date.now(),
    schemaVersion: 1,
    ...overrides,
  };
}

function seedStorage(data: unknown) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

beforeEach(() => {
  localStorage.removeItem(STORAGE_KEY);
});

describe("hydration", () => {
  it("loads empty cart when storage is empty", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toEqual([]);
    expect(result.current.totalQuantity).toBe(0);
    expect(result.current.subtotalAmount).toBe(0);
  });

  it("loads valid cart from storage", async () => {
    seedStorage({ schemaVersion: 1, items: [makeItem({ quantity: 2 })], updatedAt: Date.now() });
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.totalQuantity).toBe(2);
  });

  it("returns empty cart for malformed JSON", async () => {
    localStorage.setItem(STORAGE_KEY, "not-json{{{");
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toEqual([]);
  });

  it("returns empty cart for wrong schema version", async () => {
    seedStorage({ schemaVersion: 999, items: [makeItem()], updatedAt: Date.now() });
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toEqual([]);
  });

  it("filters invalid items during hydration", async () => {
    seedStorage({
      schemaVersion: 1,
      items: [makeItem({ cartKey: "valid::M" }), { invalid: true }, null, "string"],
      updatedAt: Date.now(),
    });
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toHaveLength(1);
  });

  it("clamps invalid quantity to valid range", async () => {
    seedStorage({
      schemaVersion: 1,
      items: [
        makeItem({ quantity: 999 }),
        makeItem({ quantity: -5, cartKey: "other::L" }),
      ],
      updatedAt: Date.now(),
    });
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items[0].quantity).toBe(10);
    expect(result.current.items[1].quantity).toBe(1);
  });
});

describe("addItem", () => {
  it("adds first item", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });

    expect(result.current.items).toHaveLength(1);
    expect(result.current.totalQuantity).toBe(1);
    expect(result.current.items[0].slug).toBe(MOCK_SLUG);
    expect(result.current.items[0].selectedSize).toBe("M");
  });

  it("merges same product and size", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 2, unitPriceAmount: MOCK_PRICE,
      });
    });

    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].quantity).toBe(3);
    expect(result.current.totalQuantity).toBe(3);
  });

  it("creates separate rows for different sizes", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "L", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });

    expect(result.current.items).toHaveLength(2);
    expect(result.current.totalQuantity).toBe(2);
  });

  it("caps merged quantity at 10", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 6, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 6, unitPriceAmount: MOCK_PRICE,
      });
    });

    expect(result.current.items[0].quantity).toBe(10);
  });

  it("does not duplicate rows with rapid double-click", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });

    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].quantity).toBe(2);
  });
});

describe("quantity updates", () => {
  it("incrementItem increases quantity", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => result.current.incrementItem("plp-horror-story-tee::M"));
    expect(result.current.items[0].quantity).toBe(2);
  });

  it("decrementItem decreases quantity", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 3, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => result.current.decrementItem("plp-horror-story-tee::M"));
    expect(result.current.items[0].quantity).toBe(2);
  });

  it("decrementItem does not go below 1", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => result.current.decrementItem("plp-horror-story-tee::M"));
    expect(result.current.items[0].quantity).toBe(1);
  });

  it("setQuantity caps at maximum", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => result.current.setQuantity("plp-horror-story-tee::M", 99));
    expect(result.current.items[0].quantity).toBe(10);
  });

  it("setQuantity enforces minimum", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 3, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => result.current.setQuantity("plp-horror-story-tee::M", 0));
    expect(result.current.items[0].quantity).toBe(1);
  });

  it("subtotalAmount updates correctly", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 2, unitPriceAmount: MOCK_PRICE,
      });
    });
    expect(result.current.subtotalAmount).toBe(298000);
  });
});

describe("remove and clear", () => {
  it("removeItem removes specific cart key", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "L", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => result.current.removeItem("plp-horror-story-tee::M"));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].selectedSize).toBe("L");
  });

  it("clearCart removes all items", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });
    act(() => result.current.clearCart());
    expect(result.current.items).toHaveLength(0);
    expect(result.current.totalQuantity).toBe(0);
  });
});

describe("persistence", () => {
  it("writes to localStorage on add", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 1, unitPriceAmount: MOCK_PRICE,
      });
    });

    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.schemaVersion).toBe(1);
    expect(saved.items).toHaveLength(1);
  });

  it("survives hook remount", async () => {
    const { result: first, unmount } = renderHook(() => useMerchCart());
    await waitFor(() => expect(first.current.isHydrated).toBe(true));
    act(() => {
      first.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 2, unitPriceAmount: MOCK_PRICE,
      });
    });
    unmount();

    const { result: second } = renderHook(() => useMerchCart());
    await waitFor(() => expect(second.current.isHydrated).toBe(true));
    expect(second.current.items).toHaveLength(1);
    expect(second.current.items[0].quantity).toBe(2);
  });

  it("persists normalized cart after add with clamped quantity", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({
        slug: MOCK_SLUG, name: MOCK_NAME, coverUrl: MOCK_COVER, coverAlt: MOCK_COVER_ALT,
        selectedSize: "M", quantity: 99, unitPriceAmount: MOCK_PRICE,
      });
    });
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.items[0].quantity).toBe(10);
  });
});
