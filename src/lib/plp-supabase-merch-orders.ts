import { z } from "zod";
import {
  DEV_SUPABASE_HOST,
  isSupabaseDevMerchOrdersEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";

export { isSupabaseDevMerchOrdersEnabled };

const lineInputSchema = z
  .object({
    variantId: z.string().min(1).max(128),
    quantity: z.number().finite(),
  })
  .strict();
const orderInputSchema = z
  .object({
    lines: z.array(lineInputSchema).max(100),
    contactName: z.string().max(120),
    contactPhone: z.string().max(20),
    customerNote: z.string().max(500).optional(),
    idempotencyKey: z.string().max(100),
  })
  .strict();
const previewLineSchema = z
  .object({
    variantId: z.string(),
    quantity: z.number(),
    productSlug: z.string(),
    productName: z.string(),
    variantName: z.string(),
    sizeLabel: z.string().nullable(),
    colorLabel: z.string().nullable(),
    sku: z.string(),
    unitPrice: z.number().nullable(),
    lineTotal: z.number(),
    coverMediaId: z.string().uuid().nullable(),
    valid: z.boolean(),
    error: z.string().nullable(),
  })
  .strict();
const previewSchema = z
  .object({
    ok: z.boolean(),
    error: z.string().nullable(),
    orderingMode: z.string().optional(),
    lines: z.array(previewLineSchema),
    subtotal: z.number().nonnegative(),
    totalQuantity: z.number().int().nonnegative(),
    lineCount: z.number().int().nonnegative(),
    currency: z.literal("IDR"),
  })
  .strict();
const submitResultSchema = z
  .object({
    orderId: z.string().min(1),
    orderNumber: z.string().min(1),
    created: z.boolean(),
  })
  .strict();
const receiptSchema = z
  .object({
    orderNumber: z.string(),
    status: z.string(),
    currency: z.string(),
    subtotalAmount: z.number().nonnegative(),
    totalAmount: z.number().nonnegative(),
    totalQuantity: z.number().int().nonnegative(),
    lineCount: z.number().int().nonnegative(),
    contactName: z.string(),
    contactPhone: z.string(),
    customerNote: z.string().nullable(),
    submittedAt: z.number(),
    createdAt: z.number(),
    items: z.array(
      z
        .object({
          productSlugSnapshot: z.string(),
          productNameSnapshot: z.string(),
          variantNameSnapshot: z.string(),
          sizeLabelSnapshot: z.string().nullable(),
          colorLabelSnapshot: z.string().nullable(),
          skuSnapshot: z.string(),
          unitPriceAmount: z.number().nonnegative(),
          quantity: z.number().int().positive(),
          lineTotalAmount: z.number().nonnegative(),
          coverMediaIdSnapshot: z.string().uuid().nullable(),
        })
        .strict(),
    ),
    events: z.array(
      z
        .object({
          eventType: z.string(),
          actorRole: z.string(),
          createdAt: z.number(),
        })
        .strict(),
    ),
  })
  .strict();

export const SUPABASE_DEV_MERCH_CHECKOUT_PREVIEW_QUERY_KEY = [
  "plp",
  "staging",
  "supabase-dev",
  "merch-checkout-preview",
] as const;

export type SupabaseMerchCheckoutLine = z.infer<typeof lineInputSchema>;
export type SupabaseMerchOrderInput = z.input<typeof orderInputSchema>;
export type SupabaseMerchCheckoutPreview = Omit<z.infer<typeof previewSchema>, "lines"> & {
  lines: Array<z.infer<typeof previewLineSchema> & { coverUrl: string | null }>;
};
export type SupabaseMerchOrderReceipt = Omit<z.infer<typeof receiptSchema>, "items"> & {
  items: Array<
    Omit<z.infer<typeof receiptSchema>["items"][number], "coverMediaIdSnapshot"> & {
      coverUrlSnapshot: string | null;
    }
  >;
};

const publicErrors: Record<string, string> = {
  merch_orders_disabled: "Pemesanan merch belum dibuka.",
  merch_member_ineligible: "Akses pemesanan merch belum tersedia untuk akun ini.",
  merch_order_variant_unavailable: "Salah satu varian pesanan tidak lagi tersedia.",
  merch_order_price_missing: "Harga salah satu varian belum tersedia.",
  merch_order_idempotency_invalid: "Sesi pesanan tidak valid. Coba kirim ulang.",
  merch_order_contact_invalid: "Informasi kontak tidak valid.",
  merch_order_empty: "Keranjang pesanan kosong.",
  merch_order_limits_exceeded: "Jumlah item pesanan melebihi batas.",
};

async function callRpc<T>(
  env: SupabaseDevRoomsEnv,
  rpc: string,
  body: Record<string, unknown>,
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch,
): Promise<T> {
  if (!isSupabaseDevMerchOrdersEnabled(env)) {
    throw new Error("Supabase DEV merch orders require explicit staging opt-in");
  }
  const { publishableKey } = validatedDevConfig(env);
  const token = await getClerkSessionToken();
  if (!token) throw new Error("Missing authenticated Clerk session");
  const response = await fetcher(`${DEV_SUPABASE_HOST}/rest/v1/rpc/${rpc}`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${token}`,
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null);
    if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string" &&
      Object.hasOwn(publicErrors, error.message)
    )
      throw new Error(publicErrors[error.message]);
    throw new Error(`Supabase DEV merch order request failed (HTTP ${response.status})`);
  }
  return (await response.json()) as T;
}

function mediaUrl(publicMediaId: string | null) {
  return publicMediaId
    ? `${DEV_SUPABASE_HOST}/functions/v1/plp-media?publicId=${publicMediaId}`
    : null;
}

export async function getSupabaseDevMerchCheckoutPreview(
  env: SupabaseDevRoomsEnv,
  lines: SupabaseMerchCheckoutLine[],
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseMerchCheckoutPreview> {
  const input = z.array(lineInputSchema).max(100).parse(lines);
  const result = previewSchema.parse(
    await callRpc<unknown>(
      env,
      "plp_merch_checkout_preview_v1",
      { p_lines: input },
      getClerkSessionToken,
      fetcher,
    ),
  );
  return {
    ...result,
    lines: result.lines.map((line) => ({ ...line, coverUrl: mediaUrl(line.coverMediaId) })),
  };
}

export async function submitSupabaseDevMerchOrder(
  env: SupabaseDevRoomsEnv,
  input: SupabaseMerchOrderInput,
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
) {
  const order = orderInputSchema.parse(input);
  return submitResultSchema.parse(
    await callRpc<unknown>(
      env,
      "plp_submit_merch_order_v1",
      { p_order: order },
      getClerkSessionToken,
      fetcher,
    ),
  );
}

export async function getSupabaseDevMerchOrderByNumber(
  env: SupabaseDevRoomsEnv,
  orderNumber: string,
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseMerchOrderReceipt | null> {
  if (!orderNumber.trim() || orderNumber.length > 64) throw new Error("Invalid order number.");
  const result = await callRpc<unknown>(
    env,
    "plp_my_merch_order_v1",
    { p_order_number: orderNumber },
    getClerkSessionToken,
    fetcher,
  );
  if (result === null) return null;
  const receipt = receiptSchema.parse(result);
  return {
    ...receipt,
    items: receipt.items.map(({ coverMediaIdSnapshot, ...item }) => ({
      ...item,
      coverUrlSnapshot: mediaUrl(coverMediaIdSnapshot),
    })),
  };
}
