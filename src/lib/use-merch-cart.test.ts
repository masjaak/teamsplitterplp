// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { useMerchCart, CART_STORAGE_KEY, LEGACY_STORAGE_KEY } from "./use-merch-cart";

const PROD_ID = "prod-123";
const VARIANT_M = "var-m-456";
const VARIANT_L = "var-l-789";
const MOCK_SLUG = "plp-horror-story-tee";
const MOCK_NAME = "PLP Horror Story Tee";
const MOCK_COVER = "/merch/placeholder-kaos.svg";
const MOCK_PRICE = 149000;

function makeV2Item(overrides: Record<string, unknown> = {}) {
  return {
    cartKey: `${PROD_ID}::${VARIANT_M}`,
    productId: PROD_ID,
    variantId: VARIANT_M,
    slug: MOCK_SLUG,
    productNameSnapshot: MOCK_NAME,
    variantNameSnapshot: "M",
    sizeLabelSnapshot: "M",
    colorLabelSnapshot: null,
    skuSnapshot: "PLP-TEE-M",
    quantity: 1,
    unitPriceAmountSnapshot: MOCK_PRICE,
    coverUrlSnapshot: MOCK_COVER,
    addedAt: Date.now(),
    schemaVersion: 2,
    stale: false,
    priceChanged: false,
    ...overrides,
  };
}

function seedV2(data: unknown) {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(data));
}

function seedV1(data: unknown) {
  localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(data));
}

beforeEach(() => {
  localStorage.removeItem(CART_STORAGE_KEY);
  localStorage.removeItem(LEGACY_STORAGE_KEY);
});

const addParams = {
  productId: PROD_ID,
  variantId: VARIANT_M,
  slug: MOCK_SLUG,
  productNameSnapshot: MOCK_NAME,
  variantNameSnapshot: "M",
  sizeLabelSnapshot: "M",
  colorLabelSnapshot: null,
  skuSnapshot: "PLP-TEE-M",
  quantity: 1,
  unitPriceAmountSnapshot: MOCK_PRICE,
  coverUrlSnapshot: MOCK_COVER,
};

const addParamsL = {
  productId: PROD_ID,
  variantId: VARIANT_L,
  slug: MOCK_SLUG,
  productNameSnapshot: MOCK_NAME,
  variantNameSnapshot: "L",
  sizeLabelSnapshot: "L",
  colorLabelSnapshot: null,
  skuSnapshot: "PLP-TEE-L",
  quantity: 1,
  unitPriceAmountSnapshot: MOCK_PRICE,
  coverUrlSnapshot: MOCK_COVER,
};

describe("v2 hydration", () => {
  it("loads empty cart when storage is empty", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toEqual([]);
    expect(result.current.totalQuantity).toBe(0);
    expect(result.current.subtotalAmount).toBe(0);
    expect(result.current.migrationState).toBe("fresh");
  });

  it("loads valid v2 cart from storage", async () => {
    seedV2({ schemaVersion: 2, items: [makeV2Item({ quantity: 2 })], updatedAt: Date.now() });
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.totalQuantity).toBe(2);
    expect(result.current.migrationState).toBe("fresh");
  });

  it("returns empty cart for malformed JSON", async () => {
    localStorage.setItem(CART_STORAGE_KEY, "not-json{{{");
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toEqual([]);
  });

  it("returns empty cart for wrong schema version", async () => {
    seedV2({ schemaVersion: 999, items: [makeV2Item()], updatedAt: Date.now() });
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toEqual([]);
  });

  it("filters invalid items during hydration", async () => {
    seedV2({
      schemaVersion: 2,
      items: [makeV2Item({ cartKey: "valid::M" }), { invalid: true }, null, "string"],
      updatedAt: Date.now(),
    });
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toHaveLength(1);
  });

  it("clamps invalid quantity to valid range", async () => {
    seedV2({
      schemaVersion: 2,
      items: [
        makeV2Item({ quantity: 999 }),
        makeV2Item({ quantity: -5, cartKey: `${PROD_ID}::${VARIANT_L}` }),
      ],
      updatedAt: Date.now(),
    });
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items[0].quantity).toBe(10);
    expect(result.current.items[1].quantity).toBe(1);
  });

  it("marks all v1 items as stale during migration", async () => {
    seedV1({
      schemaVersion: 1,
      items: [
        {
          cartKey: "tee::M",
          slug: MOCK_SLUG,
          name: MOCK_NAME,
          coverUrl: MOCK_COVER,
          coverAlt: "alt",
          selectedSize: "M",
          quantity: 2,
          unitPriceAmount: MOCK_PRICE,
          addedAt: Date.now(),
          schemaVersion: 1,
        },
      ],
      updatedAt: Date.now(),
    });
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].stale).toBe(true);
    expect(result.current.migrationState).toBe("v1_migrated");
    expect(result.current.ambiguousMigrations).toHaveLength(1);
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
  });
});

describe("v2 addItem", () => {
  it("adds first item with variantId key", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem(addParams);
    });

    expect(result.current.items).toHaveLength(1);
    expect(result.current.totalQuantity).toBe(1);
    expect(result.current.items[0].variantId).toBe(VARIANT_M);
    expect(result.current.items[0].cartKey).toBe(`${PROD_ID}::${VARIANT_M}`);
  });

  it("merges same variant", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem(addParams);
    });
    act(() => {
      result.current.addItem({ ...addParams, quantity: 2 });
    });

    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].quantity).toBe(3);
    expect(result.current.totalQuantity).toBe(3);
  });

  it("creates separate rows for different variants", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem(addParams);
    });
    act(() => {
      result.current.addItem(addParamsL);
    });

    expect(result.current.items).toHaveLength(2);
    expect(result.current.totalQuantity).toBe(2);
  });

  it("caps merged quantity at 10", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({ ...addParams, quantity: 6 });
    });
    act(() => {
      result.current.addItem({ ...addParams, quantity: 6 });
    });

    expect(result.current.items[0].quantity).toBe(10);
  });

  it("does not duplicate rows with rapid double-click", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem(addParams);
      result.current.addItem(addParams);
    });

    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].quantity).toBe(2);
  });
});

describe("v2 quantity updates", () => {
  it("incrementItem increases quantity", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => result.current.addItem(addParams));
    act(() => result.current.incrementItem(`${PROD_ID}::${VARIANT_M}`));
    expect(result.current.items[0].quantity).toBe(2);
  });

  it("incrementItem does not increase stale item", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => result.current.addItem(addParams));
    act(() => result.current.markStale(`${PROD_ID}::${VARIANT_M}`));
    act(() => result.current.incrementItem(`${PROD_ID}::${VARIANT_M}`));
    expect(result.current.items[0].quantity).toBe(1);
  });

  it("decrementItem decreases quantity", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => result.current.addItem({ ...addParams, quantity: 3 }));
    act(() => result.current.decrementItem(`${PROD_ID}::${VARIANT_M}`));
    expect(result.current.items[0].quantity).toBe(2);
  });

  it("decrementItem does not go below 1", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => result.current.addItem({ ...addParams, quantity: 1 }));
    act(() => result.current.decrementItem(`${PROD_ID}::${VARIANT_M}`));
    expect(result.current.items[0].quantity).toBe(1);
  });
});

describe("v2 stale and price change", () => {
  it("marks item stale", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => result.current.addItem(addParams));
    act(() => result.current.markStale(`${PROD_ID}::${VARIANT_M}`));
    expect(result.current.items[0].stale).toBe(true);
    expect(result.current.staleItems).toHaveLength(1);
    expect(result.current.validItems).toHaveLength(0);
  });

  it("detects price change", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => result.current.addItem(addParams));
    act(() => result.current.markPriceChanged(`${PROD_ID}::${VARIANT_M}`, 199000));
    expect(result.current.items[0].priceChanged).toBe(true);
  });

  it("resets price changed after update", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => result.current.addItem(addParams));
    act(() => result.current.markPriceChanged(`${PROD_ID}::${VARIANT_M}`, 199000));
    act(() => result.current.updatePriceSnapshot(`${PROD_ID}::${VARIANT_M}`, 199000));
    expect(result.current.items[0].priceChanged).toBe(false);
    expect(result.current.items[0].unitPriceAmountSnapshot).toBe(199000);
  });
});

describe("v2 remove and clear", () => {
  it("removeItem removes specific cart key", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem(addParams);
      result.current.addItem(addParamsL);
    });
    act(() => result.current.removeItem(`${PROD_ID}::${VARIANT_M}`));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].variantId).toBe(VARIANT_L);
  });

  it("clearCart removes all items", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => result.current.addItem(addParams));
    act(() => result.current.clearCart());
    expect(result.current.items).toHaveLength(0);
    expect(result.current.totalQuantity).toBe(0);
  });
});

describe("v2 persistence", () => {
  it("writes to localStorage on add", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem(addParams);
    });

    const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY)!);
    expect(saved.schemaVersion).toBe(2);
    expect(saved.items).toHaveLength(1);
  });

  it("survives hook remount", async () => {
    const { result: first, unmount } = renderHook(() => useMerchCart());
    await waitFor(() => expect(first.current.isHydrated).toBe(true));
    act(() => {
      first.current.addItem(addParams);
    });
    unmount();

    const { result: second } = renderHook(() => useMerchCart());
    await waitFor(() => expect(second.current.isHydrated).toBe(true));
    expect(second.current.items).toHaveLength(1);
    expect(second.current.items[0].quantity).toBe(1);
  });

  it("persists normalized cart after add with clamped quantity", async () => {
    const { result } = renderHook(() => useMerchCart());
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    act(() => {
      result.current.addItem({ ...addParams, quantity: 99 });
    });
    const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY)!);
    expect(saved.items[0].quantity).toBe(10);
  });
});
