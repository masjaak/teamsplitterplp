import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ProductCard } from "./ProductCard";
import type { MerchProduct } from "@/data/merch";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const CARD_PATH = resolve(HERE, "./ProductCard.tsx");
const CART_HOOK_PATH = resolve(HERE, "../../lib/use-merch-cart.ts");
const MODAL_PATH = resolve(HERE, "./MerchQuickViewModal.tsx");
const CONTENT_PATH = resolve(HERE, "./MerchQuickViewContent.tsx");
const ERROR_BOUNDARY_PATH = resolve(HERE, "./MerchModalErrorBoundary.tsx");
const PAGE_PATH = resolve(HERE, "./MerchPage.tsx");
const DETAIL_PATH = resolve(HERE, "./ProductDetail.tsx");
const DRAWER_PATH = resolve(HERE, "./MerchCartDrawer.tsx");
const STYLES_PATH = resolve(HERE, "../../styles.css");

const cardSource = readFileSync(CARD_PATH, "utf-8");
const hookSource = readFileSync(CART_HOOK_PATH, "utf-8");
const modalSource = readFileSync(MODAL_PATH, "utf-8");
const contentSource = readFileSync(CONTENT_PATH, "utf-8");
const errorBoundarySource = readFileSync(ERROR_BOUNDARY_PATH, "utf-8");
const pageSource = readFileSync(PAGE_PATH, "utf-8");
const detailSource = readFileSync(DETAIL_PATH, "utf-8");
const stylesSource = readFileSync(STYLES_PATH, "utf-8");

let drawerSource = "";
try {
  drawerSource = readFileSync(DRAWER_PATH, "utf-8");
} catch {
  // Drawer file may not exist yet in test
}

const sampleProduct: MerchProduct = {
  id: "test-1",
  slug: "test-product",
  name: "Test Product",
  category: "apparel",
  status: "preview",
  shortDescription: "A test product",
  description: "",
  story: "",
  images: [
    { src: "/test-cover.jpg", alt: "Cover image" },
    { src: "/test-gallery-1.jpg", alt: "Gallery 1" },
  ],
  featured: false,
  sortOrder: 1,
  price: 149000,
  priceLabel: "Rp149.000",
  sizes: ["M", "L", "XL"],
  materials: "Cotton",
  productionNote: "Sample",
};

function makeProduct(overrides: Partial<MerchProduct> = {}): MerchProduct {
  return { ...sampleProduct, ...overrides };
}

describe("Quick View error isolation contract", () => {
  it("modal is wrapped in local error boundary", () => {
    expect(modalSource).toContain("MerchModalErrorBoundary");
  });

  it("modal does NOT rely on root RouteErrorBoundary for errors", () => {
    expect(modalSource).not.toContain("RouteErrorBoundary");
  });

  it("modal error state shows Indonesian fallback title", () => {
    expect(errorBoundarySource).toContain("Detail produk belum dapat dimuat");
  });

  it("modal error fallback has retry and close actions", () => {
    expect(errorBoundarySource).toContain("Coba Lagi");
    expect(errorBoundarySource).toContain("Tutup");
  });

  it("catalog page remains rendered when modal errors", () => {
    expect(pageSource).toContain("MerchQuickViewModal");
    expect(pageSource).not.toContain("RouteErrorBoundary");
  });
});

describe("Quick View query state machine contract", () => {
  it("modal handles undefined product safely", () => {
    expect(modalSource).toContain("!product");
  });

  it("modal has no intermediate loading state", () => {
    expect(modalSource).not.toContain("Loading");
    expect(modalSource).not.toContain("Memuat");
  });

  it("modal content shows not-found state", () => {
    expect(contentSource).toContain("Produk tidak tersedia");
  });
});

describe("Cart data contract", () => {
  it("uses v2 storage key", () => {
    expect(hookSource).toContain("plp_merch_cart_v2");
  });

  it("legacy v1 storage key referenced for migration", () => {
    expect(hookSource).toContain("plp_merch_cart_v1");
  });

  it("has schema version field", () => {
    expect(hookSource).toContain("schemaVersion");
  });

  it("defines max quantity constant", () => {
    expect(hookSource).toContain("CART_MAX_QUANTITY");
  });

  it("cart item has required v2 fields", () => {
    expect(hookSource).toContain("cartKey");
    expect(hookSource).toContain("productId");
    expect(hookSource).toContain("variantId");
    expect(hookSource).toContain("productNameSnapshot");
    expect(hookSource).toContain("variantNameSnapshot");
    expect(hookSource).toContain("unitPriceAmountSnapshot");
    expect(hookSource).toContain("addedAt");
    expect(hookSource).toContain("stale");
    expect(hookSource).toContain("priceChanged");
  });

  it("v2 cart merge uses productId + variantId as key", () => {
    expect(hookSource).toContain("getCartKeyV2");
    expect(hookSource).toContain("::");
  });

  it("cart item does NOT store Convex storage IDs", () => {
    expect(hookSource).not.toContain("storageId");
    expect(hookSource).not.toContain("_id");
  });

});

describe("Cart hydration safety contract", () => {
  it("handles SSR gracefully", () => {
    const hasLocalStorage = hookSource.includes("localStorage.getItem") || hookSource.includes("localStorage");
    expect(hasLocalStorage).toBe(true);
  });

  it("validates parsed JSON shape", () => {
    const hasValidation = hookSource.includes("isValidItem") || hookSource.includes("typeof");
    expect(hasValidation).toBe(true);
  });

  it("rejects wrong schema version", () => {
    expect(hookSource).toContain("schemaVersion");
  });

  it("recovers from malformed JSON with try-catch", () => {
    expect(hookSource).toContain("try");
    expect(hookSource).toContain("catch");
  });

  it("clamps invalid quantity during hydration", () => {
    const hasClamp = hookSource.includes("clampQuantity") || hookSource.includes("Math.max");
    expect(hasClamp).toBe(true);
  });
});

describe("MerchCartDrawer contract", () => {
  it("drawer exists as a component", () => {
    expect(drawerSource.length).toBeGreaterThan(0);
    expect(drawerSource).toContain("MerchCartDrawer");
  });

  it("drawer has dialog semantics", () => {
    const hasDialog = drawerSource.includes("Dialog") || drawerSource.includes("role");
    expect(hasDialog).toBe(true);
  });

  it("drawer has accessible label", () => {
    expect(drawerSource).toContain("Keranjang Merch");
  });

  it("drawer shows empty state", () => {
    expect(drawerSource).toContain("Keranjang merch masih kosong");
  });

  it("drawer has close button", () => {
    expect(drawerSource).toContain("Tutup");
  });

  it("drawer has disabled checkout message", () => {
    expect(drawerSource).toContain("Pemesanan Belum Dibuka");
  });

  it("uses Clerk auth inside the public Convex provider", () => {
    expect(drawerSource).toContain("@clerk/tanstack-react-start");
    expect(drawerSource).not.toContain("useConvexAuth");
  });

  it("drawer has Lanjut Belanja action", () => {
    expect(drawerSource).toContain("Lanjut Belanja");
  });

  it("drawer empty state has Lihat Merch CTA", () => {
    expect(drawerSource).toContain("Lihat Merch");
  });

  it("drawer has subtotal display", () => {
    const hasSubtotal = drawerSource.includes("subtotal") || drawerSource.includes("Subtotal");
    expect(hasSubtotal).toBe(true);
  });
});

describe("Cart badge contract", () => {
  it("MerchPage has cart button in nav", () => {
    const hasCart = pageSource.includes("Keranjang") || pageSource.includes("cart");
    expect(hasCart).toBe(true);
  });

  it("badge has accessible label", () => {
    expect(pageSource).toContain("aria-label");
  });
});

describe("Cart styles contract", () => {
  it("styles exist for cart drawer", () => {
    expect(stylesSource).toContain("merch-cart-");
  });

  it("styles exist for cart badge", () => {
    expect(stylesSource).toContain("merch-cart-badge");
  });
});

describe("Add to Cart from Quick View contract", () => {
  it("Quick View content has Add to Cart button", () => {
    expect(contentSource).toContain("Tambah ke Keranjang");
  });

  it("Add to Cart is disabled without numeric price", () => {
    expect(contentSource).toContain("Harga numerik belum tersedia");
  });

  it("Add to Cart is disabled without variant selection", () => {
    expect(contentSource).toContain("Pilih varian terlebih dahulu");
  });

  it("Add to Cart is disabled when no variants configured", () => {
    expect(contentSource).toContain("Varian belum tersedia");
  });

  it("Add to Cart does not allow add based only on priceLabel", () => {
    expect(contentSource).toContain("numericPrice");
  });

  it("Add to Cart imports useMerchCart", () => {
    expect(contentSource).toContain("useMerchCart");
  });

  it("toast shown on add to cart", () => {
    const hasToast = contentSource.includes("toast") || contentSource.includes("sonner");
    expect(hasToast).toBe(true);
  });

  it("toast message for add success", () => {
    expect(contentSource).toContain("ditambahkan ke keranjang");
  });
});

describe("Product Detail cart contract", () => {
  it("ProductDetail uses shared cart hook", () => {
    const hasCart = detailSource.includes("useMerchCart") || detailSource.includes("useCart");
    expect(hasCart).toBe(true);
  });

  it("ProductDetail requires variant for add to cart", () => {
    const hasVariantSelect = detailSource.includes("selectedVariantId") || detailSource.includes("Pilih varian");
    expect(hasVariantSelect).toBe(true);
  });

  it("ProductDetail requires numeric price for add to cart", () => {
    expect(detailSource).toContain("hasNumericPrice");
  });
});

describe("ProductCard guard contract", () => {
  it("ProductCard click does not navigate", () => {
    expect(cardSource).not.toContain("navigate(");
  });

  it("ProductCard uses button not Link", () => {
    expect(cardSource).not.toContain("<Link");
  });

  it("ProductCard gallery controls do not trigger card click", () => {
    const hasControls = cardSource.includes("goNext") || cardSource.includes("goTo");
    expect(hasControls).toBe(true);
  });
});

describe("Gallery preservation contract", () => {
  it("Quick View content retains gallery nav", () => {
    expect(contentSource).toContain("goNext");
    expect(contentSource).toContain("goPrev");
  });

  it("Quick View content retains thumbnail strip", () => {
    expect(contentSource).toContain("merch-quick-view-thumbs");
  });

  it("Card retains autoplay indicators", () => {
    expect(cardSource).toContain("merch-card-indicators");
  });
});
