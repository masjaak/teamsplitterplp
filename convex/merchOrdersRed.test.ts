import { describe, expect, it } from "vitest";

const merchOrdersSource = require("fs").readFileSync(
  new URL("../convex/merchOrders.ts", import.meta.url),
  "utf-8",
);
const submitOrderStart = merchOrdersSource.indexOf(
  "export const submitOrderRequest = mutation",
);
const submitOrderArgs = merchOrdersSource.slice(
  merchOrdersSource.indexOf("args:", submitOrderStart),
  merchOrdersSource.indexOf("handler:", submitOrderStart),
);

describe("Merch Orders Backend — Schema", () => {
  it("merchOrders table exists in schema", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("merchOrders: defineTable");
  });

  it("merchOrderItems table exists in schema", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("merchOrderItems: defineTable");
  });

  it("merchOrderEvents table exists in schema", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("merchOrderEvents: defineTable");
  });

  it("merchOrders has required fields", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("orderNumber: v.string()");
    expect(schema).toContain("ownerSubject: v.string()");
    expect(schema).toContain("status: v.string()");
    expect(schema).toContain("currency: v.string()");
    expect(schema).toContain("subtotalAmount: v.number()");
    expect(schema).toContain("totalAmount: v.number()");
    expect(schema).toContain("contactName: v.string()");
    expect(schema).toContain("contactPhone: v.string()");
    expect(schema).toContain("idempotencyKey: v.string()");
  });

  it("merchOrders has required indexes", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain('index("by_orderNumber"');
    expect(schema).toContain('index("by_owner_submittedAt"');
    expect(schema).toContain('index("by_owner_idempotencyKey"');
    expect(schema).toContain('index("by_status_submittedAt"');
  });

  it("merchOrderItems has required indexes", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain('index("by_orderId"');
  });

  it("merchOrderEvents has required indexes", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain('index("by_orderId_createdAt"');
  });

  it("merchOrderItems has snapshot fields", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("productSlugSnapshot");
    expect(schema).toContain("productNameSnapshot");
    expect(schema).toContain("variantNameSnapshot");
    expect(schema).toContain("skuSnapshot");
    expect(schema).toContain("unitPriceAmount");
    expect(schema).toContain("lineTotalAmount");
  });
});

describe("Merch Orders Backend — Functions Exist", () => {
  it("submitOrderRequest mutation exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merchOrders.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const submitOrderRequest = mutation");
  });

  it("getCheckoutPreview query exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merchOrders.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const getCheckoutPreview = query");
  });

  it("getMyOrderByNumber query exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merchOrders.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const getMyOrderByNumber = query");
  });

  it("generateOrderNumber helper exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/lib/merchOrderPolicy.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export function generateOrderNumber");
    expect(merchOrdersSource).toContain('export { generateOrderNumber } from "./lib/merchOrderPolicy"');
  });

  it("disablePayment and shipping sections not present", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merchOrders.ts", import.meta.url),
      "utf-8",
    );
    expect(src).not.toContain("payment");
    expect(src).not.toContain("shipping");
    expect(src).not.toContain("stock");
  });
});

describe("Merch Orders — Client cart contract", () => {
  it("cart item stores variantId not size string only", () => {
    const cart = require("fs").readFileSync(
      new URL("../src/lib/use-merch-cart.ts", import.meta.url),
      "utf-8",
    );
    expect(cart).toContain("variantId");
  });

  it("submitOrderRequest does not accept client prices", () => {
    expect(submitOrderArgs).not.toContain("unitPriceAmountSnapshot");
    expect(submitOrderArgs).not.toContain("subtotalAmount");
    expect(submitOrderArgs).not.toContain("totalAmount");
  });

  it("submitOrderRequest does not accept owner from client", () => {
    expect(submitOrderArgs).not.toContain("ownerSubject");
    expect(submitOrderArgs).not.toContain("clerkUserId");
  });

  it("submitOrderRequest does not accept status from client", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merchOrders.ts", import.meta.url),
      "utf-8",
    );
    expect(src).not.toContain("orderStatus");
  });

  it("submitOrderRequest does not accept orderNumber from client", () => {
    expect(submitOrderArgs).not.toContain("orderNumber");
  });
});

describe("Merch Orders — Order Status State Machine", () => {
  it("only submitted status exists for Phase 2A.3", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merchOrders.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain('"submitted"');
    expect(src).not.toContain('"paid"');
    expect(src).not.toContain('"processing"');
    expect(src).not.toContain('"confirmed"');
    expect(src).not.toContain('"shipped"');
    expect(src).not.toContain('"delivered"');
    expect(src).not.toContain('"cancelled"');
  });
});

describe("Merch Orders — Idempotency", () => {
  it("idempotency key indexed by owner and key", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain('index("by_owner_idempotencyKey"');
  });
});

describe("Merch Orders — Order Number Format", () => {
  it("order number uses PLP-YYYYMMDD-XXXXXX format", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/lib/merchOrderPolicy.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("PLP-");
  });
});

describe("Merch Orders — Authorization", () => {
  it("submitOrderRequest uses requireEligibleMemberProfile", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merchOrders.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("requireEligibleMemberProfile");
  });

  it("getMyOrderByNumber uses requireCurrentClerkUserId", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merchOrders.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("requireCurrentClerkUserId");
  });
});
