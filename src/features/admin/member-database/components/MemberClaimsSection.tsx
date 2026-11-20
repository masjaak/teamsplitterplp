import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  useMutation as useTanstackMutation,
  useQuery as useTanstackQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { X, CheckCircle2, ShieldCheck } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { useSlowLoading } from "@/lib/use-slow-loading";
import {
  type PendingClaim,
  type ListResult,
  type MemberRowDto,
  type ClaimedMember,
  type ClaimRowDto,
} from "./../types";
import { StatusBadge } from "./MemberDatabasePresentation";
import { callSupabaseDevPortalAdmin } from "@/lib/plp-supabase-admin";
import { getSupabaseAdminToken } from "@/lib/admin-auth";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevMemberDatabaseEnabled,
} from "@/lib/plp-supabase-dev-config";

export function PendingClaimsSection() {
  const useSupabase = isSupabaseDevMemberDatabaseEnabled(getSupabaseDevRoomsEnvFromVite());
  return useSupabase ? <SupabasePendingClaimsSection /> : <ConvexPendingClaimsSection />;
}

function ConvexPendingClaimsSection() {
  const adminToken = getAdminToken();
  const claims = useQuery(
    anyApi.memberLink.listPendingMemberClaims,
    adminToken ? { adminToken } : "skip",
  ) as PendingClaim[] | undefined;
  const claimedResult = useQuery(
    anyApi.memberDatabase.listMemberDatabaseRows,
    adminToken ? { adminToken, status: "claimed", limit: 1000 } : "skip",
  ) as ListResult | undefined;
  const review = useAdminMutation(anyApi.memberLink.reviewMemberClaim);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loading = claims === undefined || claimedResult === undefined;
  const slowLoading = useSlowLoading(loading);
  const pendingRows = claims ?? [];
  const claimedRows = useMemo(() => {
    return (claimedResult?.rows ?? []).map(claimedMemberFromRow);
  }, [claimedResult?.rows]);

  async function decide(claimId: string, decision: "approved" | "rejected") {
    if (decision === "rejected" && !confirm("Tolak klaim ini?")) return;
    setBusyId(claimId);
    try {
      await review({ claimId, decision });
      toast.success(
        decision === "approved"
          ? "Klaim disetujui. Data member sudah tersambung."
          : "Klaim ditolak.",
      );
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal memproses klaim."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-[var(--ink)]" />
        <h2 className="text-base font-bold text-[var(--ink)]">Klaim Member</h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Cek apakah akun ini benar milik member yang dipilih.
      </p>

      <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-[var(--ink-muted)]">
        <span className="rounded-full border border-[var(--line)] px-3 py-1.5">
          Pending ({pendingRows.length})
        </span>
        <span className="rounded-full border border-[var(--line)] px-3 py-1.5">
          Claimed ({claimedResult?.total ?? claimedRows.length})
        </span>
      </div>

      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat klaim…</p>
      )}

      {!loading && (
        <div className="mt-5 space-y-6">
          <div>
            <h3 className="text-sm font-bold text-[var(--ink)]">Pending Claims</h3>
            <PendingClaimsList claims={pendingRows} busyId={busyId} onDecide={decide} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[var(--ink)]">Claimed Members</h3>
            <ClaimedMembersList rows={claimedRows} />
          </div>
        </div>
      )}
    </section>
  );
}

function SupabasePendingClaimsSection() {
  const env = getSupabaseDevRoomsEnvFromVite();
  const adminToken = getSupabaseAdminToken();
  const queryClient = useQueryClient();
  const claims = useTanstackQuery({
    queryKey: ["plp", "supabase-dev", "member-claims", "pending"],
    queryFn: () =>
      callSupabaseDevPortalAdmin<PendingClaim[]>(env, "listPendingMemberClaims", {
        adminToken: adminToken!,
      }),
    enabled: Boolean(adminToken),
    retry: false,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
  const claimedResult = useTanstackQuery({
    queryKey: ["plp", "supabase-dev", "member-claims", "claimed"],
    queryFn: () =>
      callSupabaseDevPortalAdmin<ListResult>(env, "listClaimedMemberRows", {
        adminToken: adminToken!,
      }),
    enabled: Boolean(adminToken),
    retry: false,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
  const review = useTanstackMutation({
    mutationFn: (input: { claimId: string; decision: "approved" | "rejected" }) => {
      const token = getSupabaseAdminToken();
      if (!token) throw new Error("Sesi admin sudah kadaluarsa. Silakan login ulang.");
      return callSupabaseDevPortalAdmin(env, "reviewMemberClaim", { adminToken: token, ...input });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["plp", "supabase-dev", "member-claims", "pending"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["plp", "supabase-dev", "member-claims", "claimed"],
        }),
      ]);
    },
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const loading = claims.isPending || claimedResult.isPending;
  const slowLoading = useSlowLoading(loading);
  const pendingRows = claims.data ?? [];
  const claimedRows = useMemo(
    () => (claimedResult.data?.rows ?? []).map(claimedMemberFromRow),
    [claimedResult.data?.rows],
  );

  if (claims.error) throw claims.error;
  if (claimedResult.error) throw claimedResult.error;

  async function decide(claimId: string, decision: "approved" | "rejected") {
    if (decision === "rejected" && !confirm("Tolak klaim ini?")) return;
    setBusyId(claimId);
    try {
      await review.mutateAsync({ claimId, decision });
      toast.success(
        decision === "approved"
          ? "Klaim disetujui. Data member sudah tersambung."
          : "Klaim ditolak.",
      );
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal memproses klaim."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-[var(--ink)]" />
        <h2 className="text-base font-bold text-[var(--ink)]">Klaim Member</h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Cek apakah akun ini benar milik member yang dipilih.
      </p>
      <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-[var(--ink-muted)]">
        <span className="rounded-full border border-[var(--line)] px-3 py-1.5">
          Pending ({pendingRows.length})
        </span>
        <span className="rounded-full border border-[var(--line)] px-3 py-1.5">
          Claimed ({claimedResult.data?.total ?? claimedRows.length})
        </span>
      </div>
      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat klaim…</p>
      )}
      {!loading && (
        <div className="mt-5 space-y-6">
          <div>
            <h3 className="text-sm font-bold text-[var(--ink)]">Pending Claims</h3>
            <PendingClaimsList claims={pendingRows} busyId={busyId} onDecide={decide} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[var(--ink)]">Claimed Members</h3>
            <ClaimedMembersList rows={claimedRows} />
          </div>
        </div>
      )}
    </section>
  );
}

function claimedMemberFromRow(row: MemberRowDto): ClaimedMember {
  return {
    memberRowId: row._id,
    memberName: row.displayName ?? null,
    plpUsername: row.plpUsername ?? null,
    mlbbName: row.mlbbNickname ?? null,
    mlbbId: row.mlbbId ?? null,
    city: row.city ?? null,
    province: row.province ?? null,
    claimedAt: row.updatedAt ?? null,
    claimedByDisplayName: "Akun terhubung",
    claimedByUsername: null,
    claimedByAvatarUrl: null,
    claimMethod: "legacy/imported",
    status: "claimed",
  };
}

function PendingClaimsList({
  claims,
  busyId,
  onDecide,
}: {
  claims: PendingClaim[];
  busyId: string | null;
  onDecide: (claimId: string, decision: "approved" | "rejected") => void;
}) {
  if (claims.length === 0) {
    return <p className="mt-4 text-sm text-[var(--ink-muted)]">Belum ada klaim yang menunggu.</p>;
  }

  return (
    <div className="mt-4 space-y-3">
      {claims.map((claim) => (
        <div
          key={claim._id}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <ClaimRequesterSummary
              name={claim.requesterName}
              emailMasked={claim.requesterEmailMasked}
              matchReason={claim.matchReason}
              confidence={claim.confidence}
              timestamp={claim.requestedAt}
              note={claim.note}
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busyId === claim._id}
                onClick={() => onDecide(claim._id, "approved")}
                className="soft-button-primary gap-1.5 text-xs disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
              </button>
              <button
                type="button"
                disabled={busyId === claim._id}
                onClick={() => onDecide(claim._id, "rejected")}
                className="soft-button-secondary gap-1.5 text-xs disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Reject
              </button>
            </div>
          </div>
          <ClaimMemberPreview row={claim.row} />
        </div>
      ))}
    </div>
  );
}

function ClaimedMembersList({ rows }: { rows: ClaimedMember[] }) {
  if (rows.length === 0) {
    return <p className="mt-4 text-sm text-[var(--ink-muted)]">Belum ada member yang terhubung.</p>;
  }

  return (
    <div className="mt-4 space-y-3">
      {rows.map((row) => (
        <div
          key={row.memberRowId}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[var(--ink)]">
                {row.memberName ?? row.mlbbName ?? row.plpUsername ?? "Member"}
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                {row.plpUsername ?? "username PLP kosong"} · {row.mlbbName ?? "MLBB kosong"} ·{" "}
                {row.city ?? "kota kosong"}
                {row.province ? `, ${row.province}` : ""}
              </p>
            </div>
            <StatusBadge status={row.status} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
            {row.claimedByAvatarUrl && (
              <img
                src={row.claimedByAvatarUrl}
                alt=""
                className="h-8 w-8 rounded-full object-cover"
              />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-[var(--ink)]">{row.claimedByDisplayName}</p>
              <p className="text-[var(--ink-muted)]">
                {row.claimedByUsername ?? "akun profile tersambung"} · {row.claimMethod} ·{" "}
                {formatOptionalDate(row.claimedAt)}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function ClaimRequesterSummary({
  name,
  emailMasked,
  matchReason,
  confidence,
  timestamp,
  note,
}: {
  name: string | null;
  emailMasked: string | null;
  matchReason: string;
  confidence: string | null;
  timestamp: number;
  note: string | null;
}) {
  return (
    <div className="text-sm">
      <p className="font-semibold text-[var(--ink)]">
        {name ?? "Member"}{" "}
        <span className="text-[var(--ink-muted)]">({emailMasked ?? "akun login tersimpan"})</span>
      </p>
      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
        Alasan: {matchReason}
        {confidence ? ` · ${confidence}` : ""} · {new Date(timestamp).toLocaleString("id-ID")}
      </p>
      {note && <p className="mt-1 text-xs text-[var(--ink-secondary)]">"{note}"</p>}
    </div>
  );
}

function ClaimMemberPreview({ row }: { row: ClaimRowDto | null }) {
  if (!row) return null;
  return (
    <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
      <p className="font-semibold text-[var(--ink)]">Data member:</p>
      <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[var(--ink-secondary)]">
        <span>Nama: {row.displayName ?? "—"}</span>
        <span>Nickname: {row.mlbbNickname ?? "—"}</span>
        <span>ID MLBB: {row.mlbbId ?? "—"}</span>
        <span>
          Role/Rank: {row.role ?? "—"} / {row.rank ?? "—"}
        </span>
        <span>Email: {row.email ?? row.emailMasked ?? "—"}</span>
        <span>Status: {row.status}</span>
      </div>
    </div>
  );
}

function formatOptionalDate(value: number | null): string {
  return value ? new Date(value).toLocaleString("id-ID") : "waktu claim tidak tersimpan";
}
