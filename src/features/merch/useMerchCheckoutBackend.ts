import { useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuth, useUser } from "@clerk/tanstack-react-start";
import { useConvexAuth } from "convex/react";
import { getSupabaseDevRoomsEnvFromVite, isSupabaseDevMerchOrdersEnabled } from "@/lib/plp-supabase-dev-config";
import {
  getSupabaseDevMerchCheckoutPreview,
  submitSupabaseDevMerchOrder,
  SUPABASE_DEV_MERCH_CHECKOUT_PREVIEW_QUERY_KEY,
  type SupabaseMerchCheckoutLine,
  type SupabaseMerchCheckoutPreview,
  type SupabaseMerchOrderInput,
} from "@/lib/plp-supabase-merch-orders";

export type MerchCheckoutPreview =
  | NonNullable<FunctionReturnType<typeof api.merchOrders.getCheckoutPreview>>
  | SupabaseMerchCheckoutPreview;

export function useMerchCheckoutBackend(lines: SupabaseMerchCheckoutLine[], cartHydrated: boolean) {
  const convexAuth = useConvexAuth();
  const { user, isLoaded } = useUser();
  const { getToken } = useAuth();
  const env = useMemo(() => getSupabaseDevRoomsEnvFromVite(), []);
  const useSupabase = isSupabaseDevMerchOrdersEnabled(env);
  const isAuthenticated = useSupabase ? Boolean(user) : convexAuth.isAuthenticated;
  const authLoading = useSupabase ? !isLoaded : convexAuth.isLoading;
  const convexSubmit = useMutation(api.merchOrders.submitOrderRequest);
  const convexPreview = useQuery(
    api.merchOrders.getCheckoutPreview,
    !useSupabase && isAuthenticated && cartHydrated && lines.length > 0
      ? { lines: lines.map((line) => ({ ...line, variantId: line.variantId as Id<"merchProductVariants"> })) }
      : "skip",
  );
  const supabasePreview = useTanstackQuery({
    queryKey: [...SUPABASE_DEV_MERCH_CHECKOUT_PREVIEW_QUERY_KEY, lines],
    queryFn: () => getSupabaseDevMerchCheckoutPreview(env, lines, () => getToken()),
    enabled: useSupabase && isAuthenticated && cartHydrated && lines.length > 0,
    retry: false,
  });

  if (useSupabase && supabasePreview.error) throw supabasePreview.error;

  const submitOrder = (request: SupabaseMerchOrderInput) => useSupabase
    ? submitSupabaseDevMerchOrder(env, request, () => getToken())
    : convexSubmit({
        ...request,
        lines: request.lines.map((line) => ({
          ...line,
          variantId: line.variantId as Id<"merchProductVariants">,
        })),
      });

  return {
    authLoading,
    isAuthenticated,
    preview: (useSupabase ? supabasePreview.data : convexPreview) as MerchCheckoutPreview | undefined,
    submitOrder,
  };
}
