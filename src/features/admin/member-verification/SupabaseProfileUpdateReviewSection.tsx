import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import { getSupabaseAdminToken } from "@/lib/admin-auth";
import {
  callSupabaseDevPortalAdmin,
  subscribeToSupabaseDevProfileUpdateAdminSignal,
} from "@/lib/plp-supabase-admin";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevProfileUpdatesEnabled,
} from "@/lib/plp-supabase-dev-config";
import { ProfileUpdateRequestCard } from "./VerificationProfileCards";
import type { ProfileUpdateReviewRequest } from "./memberVerificationState";

type PendingPage = {
  rows: ProfileUpdateReviewRequest[];
  totalMatched: number;
  hasMore: boolean;
  nextCursor: string | null;
};

export function SupabaseProfileUpdateReviewSection() {
  const env = useMemo(() => getSupabaseDevRoomsEnvFromVite(), []);
  const adminToken = getSupabaseAdminToken();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const queryKey = ["plp", "supabase-dev", "profile-update-review", debouncedSearch] as const;
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    enabled: Boolean(adminToken) && isSupabaseDevProfileUpdatesEnabled(env),
    retry: false,
    refetchInterval: 15_000,
    queryFn: ({ pageParam }) =>
      callSupabaseDevPortalAdmin<PendingPage>(env, "listPendingProfileUpdateRequests", {
        adminToken: adminToken!,
        search: debouncedSearch,
        limit: 25,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    getNextPageParam: (page) => (page.hasMore ? (page.nextCursor ?? undefined) : undefined),
  });

  useEffect(
    () =>
      subscribeToSupabaseDevProfileUpdateAdminSignal(env, () => {
        void queryClient.invalidateQueries({
          queryKey: ["plp", "supabase-dev", "profile-update-review"],
        });
      }),
    [env, queryClient],
  );

  const review = useMutation({
    mutationFn: (input: {
      requestId: string;
      decision: "approved" | "rejected";
      reason?: string;
    }) =>
      callSupabaseDevPortalAdmin<{ ok: true; requestId: string; status: string }>(
        env,
        "reviewProfileUpdateRequest",
        { adminToken: adminToken!, ...input },
      ),
    onSuccess: async (result, input) => {
      if (!result.ok || result.status !== input.decision) {
        toast.error("Gagal memproses update profile.");
        return;
      }
      toast.success(
        input.decision === "approved"
          ? "Update profile berhasil diapprove."
          : "Update profile berhasil direject.",
      );
      await queryClient.invalidateQueries({
        queryKey: ["plp", "supabase-dev", "profile-update-review"],
      });
    },
    onError: (error) => toast.error(extractErrorMessage(error, "Gagal memproses update profile.")),
  });

  const rows = query.data?.pages.flatMap((page) => page.rows) ?? [];
  const total = query.data?.pages[0]?.totalMatched ?? 0;

  async function runAction(requestId: string, action: "approve_update" | "reject_update") {
    if (busyId || !adminToken) return;
    const reason =
      action === "reject_update"
        ? window.prompt("Alasan reject update profile? Kosongkan kalau tidak perlu.")?.trim() ||
          undefined
        : undefined;
    setBusyId(requestId);
    try {
      await review.mutateAsync({
        requestId,
        decision: action === "approve_update" ? "approved" : "rejected",
        ...(reason ? { reason } : {}),
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div>
        <p className="eyebrow">Verifikasi Member / Supabase DEV</p>
        <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Profile Updates</h2>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Perubahan member verified tetap menunggu keputusan admin sebelum diterapkan.
        </p>
      </div>
      <label className="relative mt-4 block">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cari nama, nickname, atau field yang berubah..."
          className="soft-input w-full pl-10!"
        />
      </label>

      {query.isPending ? (
        <p role="status" className="mt-4 text-sm text-[var(--ink-muted)]">
          Memuat update profil...
        </p>
      ) : null}
      {query.isError ? (
        <div
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          role="alert"
        >
          <p>Update profil gagal dimuat.</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="soft-button-secondary mt-3"
          >
            Coba lagi
          </button>
        </div>
      ) : null}
      {!query.isPending && !query.isError && rows.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">
          Belum ada update profile verified member yang menunggu review.
        </p>
      ) : null}
      {rows.length > 0 ? (
        <>
          <p className="mt-4 text-xs font-semibold text-[var(--ink-muted)]">Pending ({total})</p>
          <div className="mt-3 space-y-3">
            {rows.map((request) => (
              <ProfileUpdateRequestCard
                key={request.requestId}
                request={request}
                busy={busyId === request.requestId}
                onAction={(requestId, action) => void runAction(requestId, action)}
              />
            ))}
          </div>
        </>
      ) : null}
      {query.hasNextPage ? (
        <button
          type="button"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
          className="soft-button-secondary mt-4"
        >
          {query.isFetchingNextPage ? "Memuat..." : "Muat update lainnya"}
        </button>
      ) : null}
    </section>
  );
}
