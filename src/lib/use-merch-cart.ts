import { useCallback, useEffect, useMemo, useState } from "react";

export const CART_STORAGE_KEY = "plp_merch_cart_v2";
export const LEGACY_STORAGE_KEY = "plp_merch_cart_v1";
export const CART_SCHEMA_VERSION = 2;
export const CART_MAX_QUANTITY = 10;
export const CART_MIN_QUANTITY = 1;

export interface MerchCartItemV2 {
  cartKey: string;
  productId: string;
  variantId: string;
  slug: string;
  productNameSnapshot: string;
  variantNameSnapshot: string;
  sizeLabelSnapshot: string | null;
  colorLabelSnapshot: string | null;
  skuSnapshot: string;
  quantity: number;
  unitPriceAmountSnapshot: number;
  coverUrlSnapshot: string;
  addedAt: number;
  schemaVersion: number;
  stale: boolean;
  priceChanged: boolean;
}

interface MerchCartDataV2 {
  schemaVersion: number;
  items: MerchCartItemV2[];
  updatedAt: number;
}

interface LegacyV1Item {
  cartKey: string;
  slug: string;
  name: string;
  coverUrl: string;
  coverAlt: string;
  selectedSize: string;
  quantity: number;
  unitPriceAmount: number;
  addedAt: number;
  schemaVersion: number;
}

export interface AddItemParams {
  productId: string;
  variantId: string;
  slug: string;
  productNameSnapshot: string;
  variantNameSnapshot: string;
  sizeLabelSnapshot: string | null;
  colorLabelSnapshot: string | null;
  skuSnapshot: string;
  quantity: number;
  unitPriceAmountSnapshot: number;
  coverUrlSnapshot: string;
}

export interface V1MigrationResult {
  migrated: number;
  ambiguous: Array<{ slug: string; size: string }>;
}

export function getCartKeyV2(productId: string, variantId: string): string {
  return `${productId}::${variantId}`;
}

function clampQuantity(q: number): number {
  return Math.max(CART_MIN_QUANTITY, Math.min(CART_MAX_QUANTITY, Math.round(q)));
}

function isValidV2Item(raw: unknown): raw is MerchCartItemV2 {
  if (!raw || typeof raw !== "object") return false;
  const i = raw as Record<string, unknown>;
  return (
    typeof i.cartKey === "string" &&
    typeof i.productId === "string" &&
    typeof i.variantId === "string" &&
    typeof i.slug === "string" &&
    typeof i.productNameSnapshot === "string" &&
    typeof i.variantNameSnapshot === "string" &&
    typeof i.quantity === "number" &&
    Number.isFinite(i.quantity) &&
    typeof i.unitPriceAmountSnapshot === "number" &&
    Number.isFinite(i.unitPriceAmountSnapshot) &&
    i.unitPriceAmountSnapshot >= 0 &&
    typeof i.addedAt === "number" &&
    typeof i.schemaVersion === "number" &&
    typeof i.stale === "boolean"
  );
}

export type MigrationState = "v1_migrated" | "fresh" | null;

function sanitizeItem(item: MerchCartItemV2): MerchCartItemV2 {
  return { ...item, quantity: clampQuantity(item.quantity) };
}

function loadV1Cart(): LegacyV1Item[] {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { schemaVersion: number; items: LegacyV1Item[] };
    if (parsed.schemaVersion !== 1) return [];
    if (!Array.isArray(parsed.items)) return [];
    return parsed.items.filter(
      (i: LegacyV1Item) =>
        typeof i.cartKey === "string" &&
        typeof i.selectedSize === "string" &&
        typeof i.slug === "string" &&
        typeof i.quantity === "number" &&
        typeof i.unitPriceAmount === "number",
    );
  } catch {
    return [];
  }
}

function loadV2Cart(): MerchCartItemV2[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MerchCartDataV2;
    if (parsed.schemaVersion !== CART_SCHEMA_VERSION) return [];
    if (!Array.isArray(parsed.items)) return [];
    return parsed.items.filter(isValidV2Item).map(sanitizeItem);
  } catch {
    return [];
  }
}

function saveV2Cart(items: MerchCartItemV2[]): void {
  const data: MerchCartDataV2 = {
    schemaVersion: CART_SCHEMA_VERSION,
    items,
    updatedAt: Date.now(),
  };
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(data));
}

export type ActiveVariantLookup = Record<
  string,
  { variantId: string; resolvedPrice: number; sizeLabel: string | null }
>;

function migrateV1Item(
  item: LegacyV1Item,
  activeVariantsBySlug: Record<string, ActiveVariantLookup>,
): MerchCartItemV2 | "ambiguous" | "skip" {
  const slug = item.slug;
  const variants = activeVariantsBySlug[slug];
  if (!variants || Object.keys(variants).length === 0) return "skip";

  const size = item.selectedSize;
  const match = Object.values(variants).find(
    (v) => v.sizeLabel?.toUpperCase() === size.toUpperCase(),
  );

  if (!match) return "ambiguous";

  return {
    cartKey: getCartKeyV2(slug, match.variantId),
    productId: slug,
    variantId: match.variantId,
    slug,
    productNameSnapshot: item.name,
    variantNameSnapshot: size,
    sizeLabelSnapshot: size,
    colorLabelSnapshot: null,
    skuSnapshot: match.variantId,
    quantity: clampQuantity(item.quantity),
    unitPriceAmountSnapshot: match.resolvedPrice,
    coverUrlSnapshot: item.coverUrl ?? "",
    addedAt: item.addedAt,
    schemaVersion: CART_SCHEMA_VERSION,
    stale: false,
    priceChanged: false,
  };
}

export function useMerchCart() {
  const [items, setItems] = useState<MerchCartItemV2[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [migrationState, setMigrationState] = useState<MigrationState>(null);
  const [ambiguousMigrations, setAmbiguousMigrations] = useState<
    Array<{ slug: string; size: string }>
  >([]);

  useEffect(() => {
    const v2Items = loadV2Cart();
    if (v2Items.length > 0) {
      setItems(v2Items);
      setIsHydrated(true);
      setMigrationState("fresh");
      return;
    }

    const v1Items = loadV1Cart();
    if (v1Items.length === 0) {
      setIsHydrated(true);
      setMigrationState("fresh");
      return;
    }

    const migrated: MerchCartItemV2[] = [];
    const ambiguous: Array<{ slug: string; size: string }> = [];

    for (const v1 of v1Items) {
      const m: MerchCartItemV2 = {
        cartKey: `legacy-${v1.cartKey}`,
        productId: v1.slug,
        variantId: v1.slug,
        slug: v1.slug,
        productNameSnapshot: v1.name,
        variantNameSnapshot: v1.selectedSize,
        sizeLabelSnapshot: v1.selectedSize,
        colorLabelSnapshot: null,
        skuSnapshot: v1.selectedSize,
        quantity: clampQuantity(v1.quantity),
        unitPriceAmountSnapshot: v1.unitPriceAmount,
        coverUrlSnapshot: v1.coverUrl ?? "",
        addedAt: v1.addedAt ?? Date.now(),
        schemaVersion: CART_SCHEMA_VERSION,
        stale: true,
        priceChanged: false,
      };
      migrated.push(m);
      ambiguous.push({ slug: v1.slug, size: v1.selectedSize });
    }

    setItems(migrated);
    setAmbiguousMigrations(ambiguous);
    setMigrationState("v1_migrated");
    setIsHydrated(true);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    saveV2Cart(migrated);
  }, []);

  const persist = useCallback((next: MerchCartItemV2[]) => {
    setItems(next);
    saveV2Cart(next);
  }, []);

  const addItem = useCallback(
    (params: AddItemParams) => {
      const quantity = clampQuantity(params.quantity);
      if (quantity < CART_MIN_QUANTITY) return;

      const cartKey = getCartKeyV2(params.productId, params.variantId);
      setItems((prev) => {
        const existing = prev.find((i) => i.cartKey === cartKey && !i.stale);
        let next: MerchCartItemV2[];
        if (existing) {
          next = prev.map((i) =>
            i.cartKey === cartKey && !i.stale
              ? { ...i, quantity: clampQuantity(i.quantity + quantity) }
              : i,
          );
        } else {
          next = [
            ...prev,
            {
              cartKey,
              productId: params.productId,
              variantId: params.variantId,
              slug: params.slug,
              productNameSnapshot: params.productNameSnapshot,
              variantNameSnapshot: params.variantNameSnapshot,
              sizeLabelSnapshot: params.sizeLabelSnapshot ?? null,
              colorLabelSnapshot: params.colorLabelSnapshot ?? null,
              skuSnapshot: params.skuSnapshot,
              quantity,
              unitPriceAmountSnapshot: params.unitPriceAmountSnapshot,
              coverUrlSnapshot: params.coverUrlSnapshot,
              addedAt: Date.now(),
              schemaVersion: CART_SCHEMA_VERSION,
              stale: false,
              priceChanged: false,
            },
          ];
        }
        saveV2Cart(next);
        return next;
      });
    },
    [],
  );

  const setQuantity = useCallback(
    (cartKey: string, quantity: number) => {
      setItems((prev) => {
        const next = prev.map((i) =>
          i.cartKey === cartKey ? { ...i, quantity: clampQuantity(quantity) } : i,
        );
        saveV2Cart(next);
        return next;
      });
    },
    [],
  );

  const incrementItem = useCallback(
    (cartKey: string) => {
      setItems((prev) => {
        const next = prev.map((i) =>
          i.cartKey === cartKey && !i.stale
            ? { ...i, quantity: clampQuantity(i.quantity + 1) }
            : i,
        );
        saveV2Cart(next);
        return next;
      });
    },
    [],
  );

  const decrementItem = useCallback(
    (cartKey: string) => {
      setItems((prev) => {
        const next = prev.map((i) =>
          i.cartKey === cartKey
            ? { ...i, quantity: Math.max(CART_MIN_QUANTITY, i.quantity - 1) }
            : i,
        );
        saveV2Cart(next);
        return next;
      });
    },
    [],
  );

  const removeItem = useCallback(
    (cartKey: string) => {
      setItems((prev) => {
        const next = prev.filter((i) => i.cartKey !== cartKey);
        saveV2Cart(next);
        return next;
      });
    },
    [],
  );

  const clearCart = useCallback(() => {
    setItems([]);
    saveV2Cart([]);
  }, []);

  const markStale = useCallback(
    (cartKey: string) => {
      setItems((prev) => {
        const next = prev.map((i) =>
          i.cartKey === cartKey ? { ...i, stale: true } : i,
        );
        saveV2Cart(next);
        return next;
      });
    },
    [],
  );

  const markPriceChanged = useCallback(
    (cartKey: string, currentPrice: number) => {
      setItems((prev) => {
        const next = prev.map((i) =>
          i.cartKey === cartKey
            ? { ...i, priceChanged: i.unitPriceAmountSnapshot !== currentPrice }
            : i,
        );
        saveV2Cart(next);
        return next;
      });
    },
    [],
  );

  const updatePriceSnapshot = useCallback(
    (cartKey: string, newPrice: number) => {
      setItems((prev) => {
        const next = prev.map((i) =>
          i.cartKey === cartKey
            ? { ...i, unitPriceAmountSnapshot: newPrice, priceChanged: false }
            : i,
        );
        saveV2Cart(next);
        return next;
      });
    },
    [],
  );

  const validItems = useMemo(() => items.filter((i) => !i.stale), [items]);
  const staleItems = useMemo(() => items.filter((i) => i.stale), [items]);

  const totalQuantity = useMemo(
    () => validItems.reduce((sum, i) => sum + i.quantity, 0),
    [validItems],
  );

  const subtotalAmount = useMemo(
    () => validItems.reduce((sum, i) => sum + i.unitPriceAmountSnapshot * i.quantity, 0),
    [validItems],
  );

  return {
    items,
    validItems,
    staleItems,
    totalQuantity,
    subtotalAmount,
    addItem,
    setQuantity,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
    markStale,
    markPriceChanged,
    updatePriceSnapshot,
    isHydrated,
    migrationState,
    ambiguousMigrations,
  };
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}
