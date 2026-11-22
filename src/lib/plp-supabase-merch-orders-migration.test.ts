import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261122170000_plp_merch_order_runtime_dev.sql",
  "utf8",
);
const contract = readFileSync("scripts/migrations/test_plp_merch_order_runtime_dev.sql", "utf8");
const rollback = readFileSync(
  "scripts/migrations/rollback_plp_merch_order_runtime_dev.sql",
  "utf8",
);
const adminHandler = readFileSync("supabase/functions/plp-admin/handler.ts", "utf8");
const orderingUi = readFileSync("src/features/admin/merch/OrderingActivationSection.tsx", "utf8");
const checkout = readFileSync("src/routes/merch.checkout.tsx", "utf8");
const checkoutBackend = readFileSync("src/features/merch/useMerchCheckoutBackend.ts", "utf8");
const receipt = readFileSync("src/routes/merch.order-success.$orderNumber.tsx", "utf8");

describe("Supabase DEV merch order transaction contract", () => {
  it("uses JWT owner, eligible profile, server price, caps, and idempotent order creation", () => {
    expect(migration).toContain("auth.jwt()->>'sub'");
    expect(migration).toContain("member_status IS DISTINCT FROM 'verified_member'");
    expect(migration).toContain("moderation_status IN ('blocked','security_review')");
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("UNIQUE(owner_subject,idempotency_key)");
    expect(migration).toContain("v_line_count>20");
    expect(migration).toContain("v_total_quantity>50");
    expect(migration).toContain("v_group.quantity>10");
    expect(migration).toContain("price_amount");
    expect(migration).toContain("merch_order_events");
    expect(migration).toContain("merch_order_runtime_controls");
    expect(migration).toContain("enabled boolean NOT NULL DEFAULT false");
    const previewLogic = migration.split("CREATE OR REPLACE FUNCTION plp_app.merch_checkout_preview_internal_v1")[1]
      ?.split("CREATE OR REPLACE FUNCTION plp_app.submit_merch_order_internal_v1")[0] ?? "";
    expect(previewLogic.match(/IF v_group\.quantity>10 THEN/g)).toHaveLength(1);
    expect(previewLogic).not.toContain("IF v_quantity>10 THEN");
    const ineligibleProfileCheck = contract.split("UPDATE plp_domain.profiles SET member_status='pending_review'")[1] ?? "";
    expect(ineligibleProfileCheck).toMatch(/v_rejected:=false;\s*BEGIN/);
  });

  it("exposes preview and own-order receipt RPCs with protected order tables", () => {
    expect(migration).toContain("public.plp_merch_checkout_preview_v1(jsonb)");
    expect(migration).toContain("public.plp_submit_merch_order_v1(jsonb)");
    expect(migration).toContain("public.plp_my_merch_order_v1(text)");
    expect(migration).toContain("REVOKE ALL ON plp_domain.merch_orders");
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.plp_submit_merch_order_v1(jsonb) TO authenticated",
    );
    expect(contract).toContain("Client-supplied owner or price was accepted");
    expect(contract).toContain("idempotency replay created a second order");
    expect(contract).toContain("Cross-owner order read was allowed");
    expect(contract).toContain("IS DISTINCT FROM 'submitted'");
    expect(contract).toContain("event.event_type='order_submitted'");
    expect(rollback).toContain("refusing rollback after Supabase merch order writes");
  });

  it("wires checkout and receipt through the staging order adapter without client prices or owners", () => {
    expect(checkout).toContain("useMerchCheckoutBackend");
    expect(checkoutBackend).toContain("getSupabaseDevMerchCheckoutPreview");
    expect(checkoutBackend).toContain("submitSupabaseDevMerchOrder");
    expect(checkoutBackend).toContain("isSupabaseDevMerchOrdersEnabled");
    expect(checkoutBackend).toContain("convexSubmit");
    expect(receipt).toContain("getSupabaseDevMerchOrderByNumber");
    expect(checkoutBackend).not.toContain("clerkUserId");
    expect(checkoutBackend).not.toContain("unitPrice");
  });

  it("keeps cached receipt data isolated when the authenticated member changes", () => {
    expect(receipt).toContain('"merch-order", user?.id, orderNumber');
  });

  it("keeps admin ordering changes capability-checked and fail-closed until readiness passes", () => {
    expect(migration).toContain("public.plp_merch_ordering_admin_v1");
    expect(migration).toContain("'{access,permissions}'");
    expect(migration).toContain("enabled=(v_mode='request_order')");
    expect(migration).toContain("catalog_authority_transferred boolean NOT NULL DEFAULT false");
    expect(migration).toContain("catalogAuthorityTransferred");
    expect(migration).toContain("WHERE singleton FOR SHARE");
    expect(migration.match(/catalog_authority_transferred IS DISTINCT FROM true/g)).toHaveLength(2);
    expect(contract).toContain("Order readiness bypassed the catalog authority transfer fence");
    expect(contract).toContain("Order runtime ignored the catalog authority transfer fence");
    expect(adminHandler).toContain('"getMerchOrderingReadiness"');
    expect(adminHandler).toContain('"setMerchOrderingMode"');
    expect(adminHandler).toContain('rpc("plp_merch_ordering_admin_v1"');
    expect(orderingUi).toContain("isSupabaseDevMerchOrdersEnabled");
    expect(orderingUi).toContain("getSupabaseDevMerchOrderingReadiness");
    expect(orderingUi).toContain("setSupabaseDevMerchOrderingMode");
  });
});
