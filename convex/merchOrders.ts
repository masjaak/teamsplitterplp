import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import { requireEligibleMemberProfile, requireCurrentClerkUserId } from "./authz";
import { resolvePrice } from "./merchVariants";

const ORDER_STATUSES = ["submitted"] as const;
type OrderStatus = (typeof ORDER_STATUSES)[number];

const MAX_LINE_COUNT = 20;
const MAX_TOTAL_QUANTITY = 50;
const MAX_QUANTITY_PER_VARIANT = 10;
const MIN_QUANTITY = 1;
const CONTACT_NAME_MAX = 120;
const CONTACT_NOTE_MAX = 500;
const PHONE_MAX = 20;

const CATEGORY_LABELS: Record<string, string> = {
  apparel: "Apparel",
  sticker: "Sticker",
  patch: "Patch",
  accessory: "Accessory",
  other: "Other",
};

function assertValidQuantity(q: number): void {
  if (!Number.isInteger(q) || q < MIN_QUANTITY || q > MAX_QUANTITY_PER_VARIANT) {
    throw new ConvexError(`Jumlah barang tidak valid. Minimum ${MIN_QUANTITY}, maksimum ${MAX_QUANTITY_PER_VARIANT} per varian.`);
  }
}

function cleanText(value: string | undefined | null, maxLength: number): string {
  if (!value) return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function normalizePhone(raw: string): string {
  let digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("+")) {
    digits = digits.slice(1);
  } else if (digits.startsWith("62") && digits.length > 2) {
  } else if (digits.length >= 10 && digits.length <= 13) {
    digits = "62" + digits;
  }
  return digits;
}

function assertValidPhone(raw: string): string {
  const cleaned = cleanText(raw, PHONE_MAX);
  if (!cleaned) throw new ConvexError("Nomor telepon wajib diisi.");
  const normalized = normalizePhone(cleaned);
  if (normalized.length < 10 || normalized.length > 15) {
    throw new ConvexError("Format nomor telepon tidak valid.");
  }
  if (!/^62[0-9]+$/.test(normalized)) {
    throw new ConvexError("Format nomor telepon tidak valid.");
  }
  return normalized;
}

function assertValidName(raw: string): string {
  const cleaned = cleanText(raw, CONTACT_NAME_MAX);
  if (!cleaned) throw new ConvexError("Nama kontak wajib diisi.");
  if (/<[^>]*>/i.test(cleaned)) throw new ConvexError("Nama kontak mengandung karakter tidak valid.");
  if (cleaned.length < 2) throw new ConvexError("Nama kontak terlalu pendek.");
  return cleaned;
}

export function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `PLP-${y}${m}${d}-${rand}`;
}

// ---------------------------------------------------------------------------
// Checkout Preview
// ---------------------------------------------------------------------------

export const getCheckoutPreview = query({
  args: {
    lines: v.array(
      v.object({
        variantId: v.id("merchProductVariants"),
        quantity: v.number(),
      }),
    ),
  },
  handler: async (ctx, { lines }) => {
    const settings = await ctx.db.query("merchSettings").first();
    const sourceMode = settings?.sourceMode ?? "static_fallback";
    const orderingMode = settings?.orderingMode ?? "disabled";

    if (sourceMode !== "managed") {
      return { ok: false as const, error: "Katalog merch belum tersedia.", lines: [] };
    }

    const resolvedLines: Array<{
      variantId: Id<"merchProductVariants">;
      quantity: number;
      productSlug: string;
      productName: string;
      variantName: string;
      sizeLabel: string | null;
      colorLabel: string | null;
      sku: string;
      unitPrice: number | null;
      lineTotal: number;
      coverUrl: string | null;
      valid: boolean;
      error: string | null;
    }> = [];

    const lineMap = new Map<string, number>();
    for (const line of lines) {
      const key = line.variantId;
      const current = lineMap.get(key) ?? 0;
      lineMap.set(key, current + line.quantity);
    }

    for (const [variantIdStr, quantity] of lineMap) {
      const variantId = variantIdStr as Id<"merchProductVariants">;
      const variant = await ctx.db.get(variantId);
      if (!variant) {
        resolvedLines.push({
          variantId,
          quantity,
          productSlug: "",
          productName: "",
          variantName: "",
          sizeLabel: null,
          colorLabel: null,
          sku: "",
          unitPrice: null,
          lineTotal: 0,
          coverUrl: null,
          valid: false,
          error: "Varian tidak ditemukan.",
        });
        continue;
      }

      if (!variant.isActive) {
        resolvedLines.push({
          variantId,
          quantity,
          productSlug: "",
          productName: "",
          variantName: variant.name,
          sizeLabel: variant.sizeLabel ?? null,
          colorLabel: variant.colorLabel ?? null,
          sku: variant.sku,
          unitPrice: null,
          lineTotal: 0,
          coverUrl: null,
          valid: false,
          error: `Varian ${variant.name} tidak lagi tersedia.`,
        });
        continue;
      }

      const product = await ctx.db.get(variant.productId);
      if (!product) {
        resolvedLines.push({
          variantId,
          quantity,
          productSlug: "",
          productName: "",
          variantName: variant.name,
          sizeLabel: variant.sizeLabel ?? null,
          colorLabel: variant.colorLabel ?? null,
          sku: variant.sku,
          unitPrice: null,
          lineTotal: 0,
          coverUrl: null,
          valid: false,
          error: "Produk tidak ditemukan.",
        });
        continue;
      }

      if (!product.isVisible || product.archivedAt || product.status !== "available" || !product.isOrderable) {
        resolvedLines.push({
          variantId,
          quantity,
          productSlug: product.slug,
          productName: product.name,
          variantName: variant.name,
          sizeLabel: variant.sizeLabel ?? null,
          colorLabel: variant.colorLabel ?? null,
          sku: variant.sku,
          unitPrice: null,
          lineTotal: 0,
          coverUrl: null,
          valid: false,
          error: `${product.name} tidak dapat dipesan saat ini.`,
        });
        continue;
      }

      const unitPrice = resolvePrice(variant, product);
      if (unitPrice === null) {
        resolvedLines.push({
          variantId,
          quantity,
          productSlug: product.slug,
          productName: product.name,
          variantName: variant.name,
          sizeLabel: variant.sizeLabel ?? null,
          colorLabel: variant.colorLabel ?? null,
          sku: variant.sku,
          unitPrice: null,
          lineTotal: 0,
          coverUrl: null,
          valid: false,
          error: `Harga varian ${variant.name} belum tersedia.`,
        });
        continue;
      }

      const coverImg = await ctx.db
        .query("merchProductImages")
        .withIndex("by_productId_role_sortOrder", (q: any) =>
          q.eq("productId", product._id).eq("role", "cover"),
        )
        .first();

      let coverUrl: string | null = null;
      if (coverImg?.storageId) {
        coverUrl = await ctx.storage.getUrl(coverImg.storageId).catch(() => null);
      }

      resolvedLines.push({
        variantId,
        quantity,
        productSlug: product.slug,
        productName: product.name,
        variantName: variant.name,
        sizeLabel: variant.sizeLabel ?? null,
        colorLabel: variant.colorLabel ?? null,
        sku: variant.sku,
        unitPrice,
        lineTotal: unitPrice * quantity,
        coverUrl,
        valid: true,
        error: null,
      });
    }

    const validLines = resolvedLines.filter((l) => l.valid);
    const subtotal = validLines.reduce((sum, l) => sum + l.lineTotal, 0);
    const totalQuantity = validLines.reduce((sum, l) => sum + l.quantity, 0);

    return {
      ok: resolvedLines.every((l) => l.valid) as boolean,
      error: resolvedLines.some((l) => !l.valid)
        ? resolvedLines.find((l) => !l.valid)!.error
        : null,
      orderingMode,
      lines: resolvedLines,
      subtotal,
      totalQuantity,
      lineCount: validLines.length,
      currency: "IDR",
    };
  },
});

// ---------------------------------------------------------------------------
// Submit Order Request
// ---------------------------------------------------------------------------

export const submitOrderRequest = mutation({
  args: {
    lines: v.array(
      v.object({
        variantId: v.id("merchProductVariants"),
        quantity: v.number(),
      }),
    ),
    contactName: v.string(),
    contactPhone: v.string(),
    customerNote: v.optional(v.string()),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const profile = await requireEligibleMemberProfile(ctx);

    const idempotencyKey = cleanText(args.idempotencyKey, 100);
    if (!idempotencyKey) {
      throw new ConvexError("Idempotency key diperlukan.");
    }

    const settings = await ctx.db.query("merchSettings").first();
    const orderingMode = settings?.orderingMode ?? "disabled";

    if (orderingMode !== "request_order") {
      throw new ConvexError("Pemesanan merch belum dibuka.");
    }

    const existingOrder = await ctx.db
      .query("merchOrders")
      .withIndex("by_owner_idempotencyKey", (q: any) =>
        q.eq("ownerSubject", profile.clerkUserId).eq("idempotencyKey", idempotencyKey),
      )
      .unique();

    if (existingOrder) {
      return {
        orderId: existingOrder._id,
        orderNumber: existingOrder.orderNumber,
        created: false,
      };
    }

    const contactName = assertValidName(args.contactName);
    const contactPhone = assertValidPhone(args.contactPhone);
    const customerNote = args.customerNote
      ? cleanText(args.customerNote, CONTACT_NOTE_MAX)
      : undefined;

    // Merge and validate lines
    const lineMap = new Map<string, number>();
    for (const line of args.lines) {
      assertValidQuantity(line.quantity);
      const key = line.variantId;
      const current = lineMap.get(key) ?? 0;
      lineMap.set(key, current + line.quantity);
    }

    if (lineMap.size === 0) {
      throw new ConvexError("Keranjang pesanan kosong.");
    }

    if (lineMap.size > MAX_LINE_COUNT) {
      throw new ConvexError(`Maksimal ${MAX_LINE_COUNT} varian berbeda per pesanan.`);
    }

    // Validate each line and resolve snapshots server-side
    const resolvedLines: Array<{
      variantId: Id<"merchProductVariants">;
      quantity: number;
    }> = [];
    let totalQuantity = 0;

    for (const [variantIdStr, quantity] of lineMap) {
      const variantId = variantIdStr as Id<"merchProductVariants">;
      const variant = await ctx.db.get(variantId);
      if (!variant) {
        throw new ConvexError("Varian tidak ditemukan.");
      }
      if (!variant.isActive) {
        throw new ConvexError(`Varian ${variant.name} tidak lagi tersedia.`);
      }

      const product = await ctx.db.get(variant.productId);
      if (!product) {
        throw new ConvexError("Produk terkait varian tidak ditemukan.");
      }
      if (!product.isVisible || product.archivedAt) {
        throw new ConvexError(`${product.name} tidak dapat dipesan saat ini.`);
      }
      if (product.status !== "available") {
        throw new ConvexError(`${product.name} belum tersedia untuk dipesan.`);
      }
      if (!product.isOrderable) {
        throw new ConvexError(`${product.name} tidak dapat dipesan saat ini.`);
      }

      const unitPrice = resolvePrice(variant, product);
      if (unitPrice === null) {
        throw new ConvexError(`Harga varian ${variant.name} belum tersedia.`);
      }

      resolvedLines.push({ variantId, quantity });
      totalQuantity += quantity;
    }

    if (totalQuantity > MAX_TOTAL_QUANTITY) {
      throw new ConvexError(`Total barang melebihi batas maksimum ${MAX_TOTAL_QUANTITY}.`);
    }

    if (totalQuantity === 0) {
      throw new ConvexError("Total barang pesanan kosong.");
    }

    // Generate unique order number
    let orderNumber = generateOrderNumber();
    let attempts = 0;
    while (await ctx.db.query("merchOrders").withIndex("by_orderNumber", (q: any) => q.eq("orderNumber", orderNumber)).unique()) {
      orderNumber = generateOrderNumber();
      attempts++;
      if (attempts > 10) {
        throw new ConvexError("Gagal menghasilkan nomor pesanan. Silakan coba lagi.");
      }
    }

    const now = Date.now();
    const lineCount = resolvedLines.length;

    // Calculate server-side amounts
    let subtotalAmount = 0;
    const itemRecords: Array<{
      orderId: Id<"merchOrders">;
      productId: Id<"merchProducts">;
      variantId: Id<"merchProductVariants">;
      productSlugSnapshot: string;
      productNameSnapshot: string;
      variantNameSnapshot: string;
      sizeLabelSnapshot: string | undefined;
      colorLabelSnapshot: string | undefined;
      skuSnapshot: string;
      unitPriceAmount: number;
      quantity: number;
      lineTotalAmount: number;
      coverUrlSnapshot: string | undefined;
      createdAt: number;
    }> = [];

    for (const { variantId, quantity } of resolvedLines) {
      const variant = await ctx.db.get(variantId)!;
      const product = await ctx.db.get(variant!.productId)!;
      const unitPrice = resolvePrice(variant!, product!)!;

      const lineTotal = unitPrice * quantity;
      subtotalAmount += lineTotal;

      let coverUrlSnapshot: string | undefined;
      const coverImg = await ctx.db
        .query("merchProductImages")
        .withIndex("by_productId_role_sortOrder", (q: any) =>
          q.eq("productId", product!._id).eq("role", "cover"),
        )
        .first();
      if (coverImg?.storageId) {
        coverUrlSnapshot =
          (await ctx.storage.getUrl(coverImg.storageId).catch(() => undefined)) ?? undefined;
      }

      itemRecords.push({
        orderId: "" as Id<"merchOrders">,
        productId: product!._id,
        variantId,
        productSlugSnapshot: product!.slug,
        productNameSnapshot: product!.name,
        variantNameSnapshot: variant!.name,
        sizeLabelSnapshot: variant!.sizeLabel ?? undefined,
        colorLabelSnapshot: variant!.colorLabel ?? undefined,
        skuSnapshot: variant!.sku,
        unitPriceAmount: unitPrice,
        quantity,
        lineTotalAmount: lineTotal,
        coverUrlSnapshot,
        createdAt: now,
      });
    }

    const totalAmount = subtotalAmount;

    // Create order
    const orderId = await ctx.db.insert("merchOrders", {
      orderNumber,
      ownerSubject: profile.clerkUserId,
      profileId: profile._id,
      status: "submitted",
      currency: "IDR",
      subtotalAmount,
      totalAmount,
      totalQuantity,
      lineCount,
      contactName,
      contactPhone,
      customerNote,
      idempotencyKey,
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    // Create order items with orderId
    for (const item of itemRecords) {
      await ctx.db.insert("merchOrderItems", {
        ...item,
        orderId,
      });
    }

    // Create order event
    await ctx.db.insert("merchOrderEvents", {
      orderId,
      eventType: "order_submitted",
      actorSubject: profile.clerkUserId,
      actorRole: "member",
      metadata: JSON.stringify({ lineCount, totalQuantity, totalAmount }),
      createdAt: now,
    });

    return {
      orderId,
      orderNumber,
      created: true,
    };
  },
});

// ---------------------------------------------------------------------------
// Read Own Order
// ---------------------------------------------------------------------------

export const getMyOrderByNumber = query({
  args: { orderNumber: v.string() },
  handler: async (ctx, { orderNumber }) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);

    const order = await ctx.db
      .query("merchOrders")
      .withIndex("by_orderNumber", (q: any) => q.eq("orderNumber", orderNumber))
      .unique();

    if (!order || order.ownerSubject !== clerkUserId) {
      return null;
    }

    const items = await ctx.db
      .query("merchOrderItems")
      .withIndex("by_orderId", (q: any) => q.eq("orderId", order._id))
      .collect();

    const events = await ctx.db
      .query("merchOrderEvents")
      .withIndex("by_orderId_createdAt", (q: any) => q.eq("orderId", order._id))
      .collect();

    const safeEvents = events.map((e) => ({
      eventType: e.eventType,
      actorRole: e.actorRole,
      createdAt: e.createdAt,
    }));

    return {
      orderNumber: order.orderNumber,
      status: order.status,
      currency: order.currency,
      subtotalAmount: order.subtotalAmount,
      totalAmount: order.totalAmount,
      totalQuantity: order.totalQuantity,
      lineCount: order.lineCount,
      contactName: order.contactName,
      contactPhone: order.contactPhone,
      customerNote: order.customerNote ?? null,
      submittedAt: order.submittedAt,
      createdAt: order.createdAt,
      items: items.map((item) => ({
        productSlugSnapshot: item.productSlugSnapshot,
        productNameSnapshot: item.productNameSnapshot,
        variantNameSnapshot: item.variantNameSnapshot,
        sizeLabelSnapshot: item.sizeLabelSnapshot ?? null,
        colorLabelSnapshot: item.colorLabelSnapshot ?? null,
        skuSnapshot: item.skuSnapshot,
        unitPriceAmount: item.unitPriceAmount,
        quantity: item.quantity,
        lineTotalAmount: item.lineTotalAmount,
        coverUrlSnapshot: item.coverUrlSnapshot ?? null,
      })),
      events: safeEvents,
    };
  },
});

// ---------------------------------------------------------------------------
// Admin: Enhanced Ordering Mode Control
// ---------------------------------------------------------------------------

export const setOrderingMode = mutation({
  args: {
    adminToken: v.string(),
    orderingMode: v.union(v.literal("disabled"), v.literal("request_order")),
  },
  handler: async (ctx, { adminToken, orderingMode }) => {
    const session = await requireAdmin(ctx, adminToken);

    if (orderingMode === "request_order") {
      // Readiness check — at least one valid orderable product exists
      const settings = await ctx.db.query("merchSettings").first();
      if (settings?.sourceMode !== "managed") {
        throw new ConvexError("Katalog belum dalam mode managed. Aktifkan managed catalog terlebih dahulu.");
      }

      const products = await ctx.db
        .query("merchProducts")
        .withIndex("by_isOrderable", (q: any) => q.eq("isOrderable", true))
        .collect();

      const validProducts = products.filter(
        (p) => p.isVisible && !p.archivedAt && p.status === "available",
      );

      if (validProducts.length === 0) {
        throw new ConvexError("Belum ada produk yang siap dipesan. Pastikan minimal satu produk aktif, visible, dan dapat dipesan.");
      }

      // Verify active variants with prices exist for at least one product
      let hasPricedVariants = false;
      for (const p of validProducts) {
        const activeVariants = await ctx.db
          .query("merchProductVariants")
          .withIndex("by_productId_isActive_sortOrder", (q: any) =>
            q.eq("productId", p._id).eq("isActive", true),
          )
          .collect();
        for (const v of activeVariants) {
          if (resolvePrice(v, p) !== null) {
            hasPricedVariants = true;
            break;
          }
        }
        if (hasPricedVariants) break;
      }

      if (!hasPricedVariants) {
        throw new ConvexError("Tidak ada varian aktif dengan harga valid. Pastikan varian memiliki harga numerik.");
      }
    }

    const existing = await ctx.db.query("merchSettings").first();
    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, { orderingMode, updatedAt: now, updatedBy: session.label });
    } else {
      await ctx.db.insert("merchSettings", {
        orderingMode,
        sourceMode: "static_fallback",
        updatedAt: now,
        updatedBy: session.label,
      });
    }

    // Audit log
    await ctx.db.insert("merchOrderEvents", {
      orderId: "" as unknown as Id<"merchOrders">,
      eventType: orderingMode === "request_order" ? "ordering_opened" : "ordering_closed",
      actorSubject: session.label ?? "admin",
      actorRole: "admin",
      metadata: undefined,
      createdAt: now,
    });

    return { ok: true, orderingMode };
  },
});

// ---------------------------------------------------------------------------
// Admin: Get ordering readiness status
// ---------------------------------------------------------------------------

export const getOrderingReadiness = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);

    const settings = await ctx.db.query("merchSettings").first();
    const orderingMode = settings?.orderingMode ?? "disabled";
    const sourceMode = settings?.sourceMode ?? "static_fallback";

    const issues: string[] = [];

    if (sourceMode !== "managed") {
      issues.push("Katalog belum dalam mode managed.");
    }

    const orderableProducts = await ctx.db
      .query("merchProducts")
      .withIndex("by_isOrderable", (q: any) => q.eq("isOrderable", true))
      .collect();

    const validOrderable = orderableProducts.filter(
      (p) => p.isVisible && !p.archivedAt && p.status === "available",
    );

    if (validOrderable.length === 0) {
      issues.push("Belum ada produk yang siap dipesan.");
    }

    let totalActiveVariants = 0;
    let totalPricedVariants = 0;
    for (const p of validOrderable) {
      const activeVariants = await ctx.db
        .query("merchProductVariants")
        .withIndex("by_productId_isActive_sortOrder", (q: any) =>
          q.eq("productId", p._id).eq("isActive", true),
        )
        .collect();
      totalActiveVariants += activeVariants.length;
      for (const v of activeVariants) {
        if (resolvePrice(v, p) !== null) {
          totalPricedVariants++;
        }
      }
    }

    if (totalActiveVariants === 0) {
      issues.push("Tidak ada varian aktif.");
    }
    if (totalPricedVariants === 0 && totalActiveVariants > 0) {
      issues.push("Tidak ada varian dengan harga numerik.");
    }

    return {
      ready: issues.length === 0,
      issues,
      orderingMode,
      sourceMode,
      orderableProductCount: validOrderable.length,
      activeVariantCount: totalActiveVariants,
      pricedVariantCount: totalPricedVariants,
    };
  },
});

// ---------------------------------------------------------------------------
// Admin: Get recent orders (minimal, for operational awareness)
// ---------------------------------------------------------------------------

export const getRecentOrders = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, { adminToken, limit }) => {
    await requireAdmin(ctx, adminToken);
    const maxLimit = Math.min(limit ?? 20, 50);

    const orders = await ctx.db
      .query("merchOrders")
      .withIndex("by_status_submittedAt", (q: any) => q.eq("status", "submitted"))
      .order("desc")
      .take(maxLimit);

    return orders.map((o) => ({
      orderNumber: o.orderNumber,
      status: o.status,
      currency: o.currency,
      totalAmount: o.totalAmount,
      totalQuantity: o.totalQuantity,
      contactName: o.contactName,
      submittedAt: o.submittedAt,
    }));
  },
});
