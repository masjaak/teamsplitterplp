import { useCallback, useEffect, useMemo, useState } from "react";

export const CART_STORAGE_KEY = "plp_merch_cart_v1";
export const CART_SCHEMA_VERSION = 1;
export const CART_MAX_QUANTITY = 10;
export const CART_MIN_QUANTITY = 1;

export interface MerchCartItem {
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

interface MerchCartData {
  schemaVersion: number;
  items: MerchCartItem[];
  updatedAt: number;
}

export interface AddItemParams {
  slug: string;
  name: string;
  coverUrl: string;
  coverAlt: string;
  selectedSize: string;
  quantity: number;
  unitPriceAmount: number;
}

export function getCartKey(slug: string, size: string): string {
  return `${slug}::${size}`;
}

function clampQuantity(q: number): number {
  return Math.max(CART_MIN_QUANTITY, Math.min(CART_MAX_QUANTITY, Math.round(q)));
}

function isValidItem(raw: unknown): raw is MerchCartItem {
  if (!raw || typeof raw !== "object") return false;
  const i = raw as Record<string, unknown>;
  return (
    typeof i.cartKey === "string" &&
    typeof i.slug === "string" &&
    typeof i.name === "string" &&
    typeof i.selectedSize === "string" &&
    typeof i.quantity === "number" &&
    Number.isFinite(i.quantity) &&
    typeof i.unitPriceAmount === "number" &&
    Number.isFinite(i.unitPriceAmount) &&
    i.unitPriceAmount >= 0
  );
}

function sanitizeItem(item: MerchCartItem): MerchCartItem {
  return { ...item, quantity: clampQuantity(item.quantity) };
}

function loadCart(): MerchCartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return [];
    const data = parsed as MerchCartData;
    if (data.schemaVersion !== CART_SCHEMA_VERSION) return [];
    if (!Array.isArray(data.items)) return [];
    return data.items.filter(isValidItem).map(sanitizeItem);
  } catch {
    return [];
  }
}

function saveCart(items: MerchCartItem[]): void {
  const data: MerchCartData = {
    schemaVersion: CART_SCHEMA_VERSION,
    items,
    updatedAt: Date.now(),
  };
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(data));
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function useMerchCart() {
  const [items, setItems] = useState<MerchCartItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setItems(loadCart());
    setIsHydrated(true);
  }, []);

  const persist = useCallback((next: MerchCartItem[]) => {
    setItems(next);
    saveCart(next);
  }, []);

  const addItem = useCallback(
    (params: AddItemParams) => {
      const quantity = clampQuantity(params.quantity);
      if (quantity < CART_MIN_QUANTITY) return;

      const cartKey = getCartKey(params.slug, params.selectedSize);
      setItems((prev) => {
        const existing = prev.find((i) => i.cartKey === cartKey);
        let next: MerchCartItem[];
        if (existing) {
          next = prev.map((i) =>
            i.cartKey === cartKey
              ? { ...i, quantity: clampQuantity(i.quantity + quantity) }
              : i,
          );
        } else {
          next = [
            ...prev,
            {
              cartKey,
              slug: params.slug,
              name: params.name,
              coverUrl: params.coverUrl,
              coverAlt: params.coverAlt,
              selectedSize: params.selectedSize,
              quantity,
              unitPriceAmount: params.unitPriceAmount,
              addedAt: Date.now(),
              schemaVersion: CART_SCHEMA_VERSION,
            },
          ];
        }
        saveCart(next);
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
        saveCart(next);
        return next;
      });
    },
    [],
  );

  const incrementItem = useCallback(
    (cartKey: string) => {
      setItems((prev) => {
        const next = prev.map((i) =>
          i.cartKey === cartKey ? { ...i, quantity: clampQuantity(i.quantity + 1) } : i,
        );
        saveCart(next);
        return next;
      });
    },
    [],
  );

  const decrementItem = useCallback(
    (cartKey: string) => {
      setItems((prev) => {
        const next = prev.map((i) =>
          i.cartKey === cartKey ? { ...i, quantity: Math.max(CART_MIN_QUANTITY, i.quantity - 1) } : i,
        );
        saveCart(next);
        return next;
      });
    },
    [],
  );

  const removeItem = useCallback(
    (cartKey: string) => {
      setItems((prev) => {
        const next = prev.filter((i) => i.cartKey !== cartKey);
        saveCart(next);
        return next;
      });
    },
    [],
  );

  const clearCart = useCallback(() => {
    setItems([]);
    saveCart([]);
  }, []);

  const totalQuantity = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items],
  );

  const subtotalAmount = useMemo(
    () => items.reduce((sum, i) => sum + i.unitPriceAmount * i.quantity, 0),
    [items],
  );

  return {
    items,
    totalQuantity,
    subtotalAmount,
    addItem,
    setQuantity,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
    isHydrated,
  };
}
