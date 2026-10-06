import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Layers } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { groupDuplicateRows, type DuplicateRow } from "@/lib/member-admin";
import { type MemberStatus } from "@/lib/member-import";
import { type MemberRowDto, type DuplicateResolverGroup, type DuplicateReasonLocal } from "./../types";
import { StatusBadge } from "./MemberDatabasePresentation";

export function DuplicateResolverTab({ onResolved }: { onResolved: () => void }) {
  const adminToken = getAdminToken();
  const result = useQuery(
    anyApi.memberDatabaseAdmin.listMemberRowsForExport,
    adminToken ? { adminToken } : "skip",
  ) as { total: number; capped: boolean; rows: MemberRowDto[] } | undefined;
  const resolveDuplicate = useAdminMutation(anyApi.memberDatabaseAdmin.resolveMemberDuplicate);
  const markStatus = useAdminMutation(anyApi.memberDatabaseAdmin.markMemberRowStatus);
  const [busy, setBusy] = useState(false);

  const loading = result === undefined;
  const slowLoading = useSlowLoading(loading);
  const groups = useMemo(() => {
    return groupDuplicateRows((result?.rows ?? []).map(toDuplicateRow)).map((group) => ({
      groupId: group.key,
      groupKey: group.key,
      groupKeyMasked: maskDuplicateGroupKey(group.key),
      count: group.rows.length,
      groupType: group.reason,
      confidence: group.reason === "plpUsername" ? ("medium" as const) : ("strong" as const),
      suggestedCanonicalId: suggestDuplicateCanonicalId(group.rows),
      rows: group.rows
        .map((row) => (result?.rows ?? []).find((source) => source._id === row.id))
        .filter((row): row is MemberRowDto => Boolean(row)),
    }));
  }, [result?.rows]);

  async function resolveGroup(group: DuplicateResolverGroup, canonicalId: string) {
    setBusy(true);
    try {
      for (const row of group.rows) {
        if (row._id === canonicalId) continue;
        await resolveDuplicate({
          canonicalRowId: canonicalId as never,
          duplicateRowId: row._id as never,
          mergeEmptyFields: true,
        });
      }
      toast.success("Duplicate sudah ditandai. Data asli tetap aman.");
      onResolved();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal resolve duplicate."));
    } finally {
      setBusy(false);
    }
  }

  async function setRowStatus(rowId: string, status: MemberStatus) {
    setBusy(true);
    try {
      await markStatus({ rowId: rowId as never, status });
      toast.success("Status diperbarui. Data asli tetap aman.");
      onResolved();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ubah status."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Layers className="h-5 w-5 text-[var(--ink)]" />
        <h2 className="text-base font-bold text-[var(--ink)]">Duplicate Resolver</h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Beresin data dobel tanpa hapus sembarangan.
      </p>

      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Mencari duplicate…</p>
      )}
      {!loading && groups.length === 0 && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Tidak ada duplicate terdeteksi.</p>
      )}

      <div className="mt-4 space-y-4">
        {groups.map((group) => (
          <DuplicateGroupCard
            key={group.groupId}
            group={group}
            busy={busy}
            onResolve={resolveGroup}
            onSetStatus={setRowStatus}
          />
        ))}
      </div>
    </section>
  );
}

function toDuplicateRow(row: MemberRowDto): DuplicateRow {
  return {
    id: row._id,
    displayName: row.displayName ?? undefined,
    plpUsername: row.plpUsername ?? undefined,
    mlbbNickname: row.mlbbNickname ?? undefined,
    mlbbId: row.mlbbId ?? undefined,
    email: row.email ?? undefined,
    phone: row.phone ?? undefined,
    status: row.status,
    matchedClerkUserId: row.matchedClerkUserId ?? undefined,
  };
}

function suggestDuplicateCanonicalId(rows: DuplicateRow[]): string | null {
  const claimed = rows.filter((row) => row.status === "claimed" || row.matchedClerkUserId);
  return claimed.length === 1 ? claimed[0].id : null;
}

function maskDuplicateGroupKey(groupKey: string): string {
  const separator = groupKey.indexOf(":");
  const type = separator >= 0 ? groupKey.slice(0, separator) : "";
  const value = separator >= 0 ? groupKey.slice(separator + 1) : groupKey;
  if (!value) return "—";
  if (type === "email") {
    const at = value.indexOf("@");
    if (at <= 0) return value;
    return `${value[0]}***${value.slice(at)}`;
  }
  if (type === "phone") {
    if (value.length <= 4) return "***";
    return `${value.slice(0, 3)}***${value.slice(-2)}`;
  }
  if (value.length <= 6) return value;
  return `${value.slice(0, 3)}***${value.slice(-2)}`;
}

function DuplicateGroupCard({
  group,
  busy,
  onResolve,
  onSetStatus,
}: {
  group: DuplicateResolverGroup;
  busy: boolean;
  onResolve: (group: DuplicateResolverGroup, canonicalId: string) => void;
  onSetStatus: (rowId: string, status: MemberStatus) => void;
}) {
  const [canonicalId, setCanonicalId] = useState(
    group.suggestedCanonicalId ?? group.rows[0]?._id ?? "",
  );
  const reasonLabel: Record<DuplicateReasonLocal, string> = {
    email: "Duplicate by email",
    mlbbId: "Duplicate by MLBB ID",
    plpUsername: "Duplicate by username",
    phone: "Duplicate by phone",
  };

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <p className="text-xs font-bold tracking-wider text-amber-700 uppercase">
        {reasonLabel[group.groupType]} · {group.groupKeyMasked} · {group.confidence} · {group.count}{" "}
        baris
      </p>
      <div className="mt-3 space-y-2">
        {group.rows.map((row) => {
          return (
            <div
              key={row._id}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`canonical-${group.groupKey}`}
                    checked={canonicalId === row._id}
                    onChange={() => setCanonicalId(row._id)}
                  />
                  <span className="font-semibold text-[var(--ink)]">
                    {row.displayName ?? row.mlbbNickname ?? "—"}
                  </span>
                  <StatusBadge status={row.status} />
                  {row.matchedClerkUserId && (
                    <span className="text-[10px] text-indigo-600">linked</span>
                  )}
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onSetStatus(row._id, "needs_review")}
                    className="rounded-md border border-[var(--line)] px-2 py-1 hover:bg-[var(--surface-frame)] disabled:opacity-50"
                  >
                    Needs review
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onSetStatus(row._id, "inactive")}
                    className="rounded-md border border-[var(--line)] px-2 py-1 hover:bg-[var(--surface-frame)] disabled:opacity-50"
                  >
                    Inactive
                  </button>
                </div>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-x-4 text-[var(--ink-secondary)] sm:grid-cols-3">
                <span>Username: {row.plpUsername ?? "—"}</span>
                <span>ID MLBB: {row.mlbbId ?? "—"}</span>
                <span>Role: {row.role ?? "—"}</span>
                <span>Rank: {row.rank ?? "—"}</span>
                <span>Kota: {row.city ?? "—"}</span>
                <span>Email: {row.email ?? "—"}</span>
              </div>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        disabled={busy || !canonicalId}
        onClick={() => onResolve(group, canonicalId)}
        className="soft-button-primary mt-3 text-xs disabled:opacity-50"
      >
        Tandai sisanya duplicate (canonical dipilih)
      </button>
    </div>
  );
}
