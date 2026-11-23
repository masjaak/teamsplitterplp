export type ProfileUpdateRequest = {
  requestId: string;
  profileId: string;
  profile?: { displayName?: string | null; plpUsername?: string | null };
  changedFields?: string[];
  currentSnapshot?: Record<string, unknown>;
  proposedChanges?: Record<string, unknown>;
  submittedAt?: number;
};

export type ProfileUpdateRequestsPage = {
  rows: ProfileUpdateRequest[];
  totalMatched: number;
  hasMore: boolean;
  nextCursor: string | null;
};

function formatValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return "-";
  return JSON.stringify(value);
}

export function ProfileUpdateReviewSection({
  page,
  busy,
  error,
  onReview,
  onLoadMore,
}: {
  page: ProfileUpdateRequestsPage | null;
  busy: boolean;
  error: string;
  onReview: (requestId: string, decision: "approved" | "rejected") => void;
  onLoadMore: (cursor: string) => void;
}) {
  return (
    <section className="soft-card mb-6 p-5">
      <h2 className="text-lg font-semibold">Profile updates yang menunggu review</h2>
      {error ? (
        <p className="mt-1 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : (
        <p className="mt-1 text-sm">
          {page?.totalMatched ?? 0} permintaan. Perubahan hanya diterapkan setelah admin menyetujui.
        </p>
      )}
      <div className="mt-4 grid gap-3">
        {(page?.rows ?? []).map((row) => (
          <article key={row.requestId} className="rounded-xl border border-[var(--line)] p-4">
            <h3 className="font-semibold">
              {row.profile?.displayName || row.profile?.plpUsername || "Member"}
            </h3>
            <p className="text-xs">Permintaan: {row.requestId}</p>
            <p className="mt-2 text-sm">Field: {(row.changedFields ?? []).join(", ") || "-"}</p>
            <details className="mt-2">
              <summary className="cursor-pointer text-sm">Periksa data sebelum approve</summary>
              <div className="mt-2 grid gap-2 text-sm">
                {(row.changedFields ?? []).map((field) => (
                  <div key={field} className="rounded-lg bg-[var(--surface-frame)] p-3">
                    <strong>{field}</strong>
                    <p>Sebelum: {formatValue(row.currentSnapshot?.[field])}</p>
                    <p>Sesudah: {formatValue(row.proposedChanges?.[field])}</p>
                  </div>
                ))}
              </div>
            </details>
            <div className="mt-3 flex gap-2">
              <button
                className="soft-button-primary"
                type="button"
                disabled={busy}
                onClick={() => onReview(row.requestId, "approved")}
              >
                Approve
              </button>
              <button
                className="soft-button-secondary"
                type="button"
                disabled={busy}
                onClick={() => onReview(row.requestId, "rejected")}
              >
                Reject
              </button>
            </div>
          </article>
        ))}
      </div>
      {page?.hasMore && page.nextCursor && (
        <button
          className="soft-button-secondary mt-4"
          type="button"
          disabled={busy}
          onClick={() => onLoadMore(page.nextCursor!)}
        >
          Muat permintaan berikutnya
        </button>
      )}
    </section>
  );
}
