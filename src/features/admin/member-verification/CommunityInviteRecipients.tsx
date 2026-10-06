import type { ReactNode, RefObject } from "react";
import type { VerificationProfile } from "./memberVerificationState";
import type { InviteStatusData, SelectionPreview } from "./CommunityInviteTypes";
import { deriveInviteStatus } from "./communityInviteState";

function joinClaimLabel(status: "pending" | "confirmed" | "rejected" | null | undefined) {
  if (status === "pending") return "Menunggu Konfirmasi";
  if (status === "confirmed") return "Bergabung Dikonfirmasi";
  if (status === "rejected") return "Klaim Ditolak";
  return "Belum Klaim";
}

export function CommunityInviteRecipients({
  selectAllRef,
  allVisibleSelected,
  selectionPreview,
  toggleAllVisible,
  selectedCount,
  hasSelection,
  openComposer,
  openReviewComposer,
  inviteFilter,
  setInviteFilter,
  claimFilter,
  setClaimFilter,
  visibleRows,
  selectionMode,
  selected,
  toggleRow,
  statusByProfile,
  joinClaimStatusByProfile,
  renderProfile,
}: {
  selectAllRef: RefObject<HTMLInputElement | null>;
  allVisibleSelected: boolean;
  selectionPreview: SelectionPreview | undefined;
  toggleAllVisible: () => void;
  selectedCount: number;
  hasSelection: boolean;
  openComposer: () => void;
  openReviewComposer: (profileIds?: string[]) => void;
  inviteFilter: string;
  setInviteFilter: (value: string) => void;
  claimFilter: string;
  setClaimFilter: (value: string) => void;
  visibleRows: VerificationProfile[];
  selectionMode: "explicit" | "all";
  selected: string[];
  toggleRow: (profileId: string) => void;
  statusByProfile: Record<string, InviteStatusData | null> | undefined;
  joinClaimStatusByProfile: Record<string, "pending" | "confirmed" | "rejected" | null> | undefined;
  renderProfile: (row: VerificationProfile) => ReactNode;
}) {
  return (
        <>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={
                    !selectionPreview ||
                    selectionPreview.selectedCount === 0 ||
                    selectionPreview.overLimit
                  }
                  onChange={toggleAllVisible}
                  aria-label="Pilih semua calon member sesuai filter server"
                />
                Pilih Semua Sesuai Filter{selectedCount > 0 ? ` (${selectedCount})` : ""}
              </label>
              <button
                type="button"
                disabled={!hasSelection}
                onClick={openComposer}
                className="soft-button-primary min-h-11 text-xs disabled:opacity-50"
              >
                Kirim Undangan Grup{selectedCount > 0 ? ` (${selectedCount})` : ""}
              </button>
              <button
                type="button"
                disabled={!hasSelection}
                onClick={() => openReviewComposer()}
                className="soft-button-secondary min-h-11 text-xs disabled:opacity-50"
              >
                Kirim Notifikasi{selectedCount > 0 ? ` (${selectedCount})` : ""}
              </button>
              <label className="ml-auto flex min-h-11 items-center gap-2 text-xs text-[var(--ink-secondary)]">
                Status undangan
                <select
                  value={inviteFilter}
                  onChange={(event) => setInviteFilter(event.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-2"
                >
                  <option value="all">Semua</option>
                  <option value="Belum Diundang">Belum Diundang</option>
                  <option value="Inbox Terkirim">Sudah Diundang</option>
                  <option value="Undangan Dibuka">Dibuka</option>
                  <option value="Link Dibuka">Link Dibuka</option>
                  <option value="Undangan Kedaluwarsa">Kedaluwarsa</option>
                  <option value="Gagal Diproses">Gagal Diproses</option>
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-2 text-xs text-[var(--ink-secondary)]">
                Join Claim
                <select
                  value={claimFilter}
                  onChange={(event) => setClaimFilter(event.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-2"
                >
                  <option value="all">Semua</option>
                  <option value="none">Belum Klaim</option>
                  <option value="pending">Menunggu Konfirmasi</option>
                  <option value="confirmed">Bergabung Dikonfirmasi</option>
                  <option value="rejected">Klaim Ditolak</option>
                </select>
              </label>
            </div>
            <p className="mt-2 text-xs text-[var(--ink-muted)]" aria-live="polite">
              {selectionPreview?.overLimit
                ? `Hasil filter berisi ${selectionPreview.selectedCount}+ member; batas campaign ${selectionPreview.maximumRecipients}. Persempit filter.`
                : `${selectedCount} calon member dipilih dari hasil filter server. Mengubah filter akan mengosongkan pilihan.`}
            </p>
          </div>

          <div className="mt-4 space-y-3">
            {visibleRows.map((row) => {
              const status = deriveInviteStatus(statusByProfile?.[row.profileId] ?? {});
              return (
                <div key={row.profileId} className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-2">
                  <div className="flex items-center justify-between gap-2 px-2 pb-2">
                    <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                      <input
                        type="checkbox"
                        checked={selectionMode === "all" || selected.includes(row.profileId)}
                        onChange={() => toggleRow(row.profileId)}
                        aria-label={`Pilih ${row.displayName || row.mlbbNickname || "member"}`}
                      />
                      Pilih untuk tindakan admin
                    </label>
                    <div className="flex flex-wrap justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openReviewComposer([row.profileId])}
                        className="soft-button-secondary min-h-11 text-xs"
                      >
                        Kirim Notifikasi
                      </button>
                      <span className="rounded-full bg-[var(--surface)] px-2 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                        {status}
                      </span>
                      <span className="rounded-full bg-[var(--surface)] px-2 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                        {joinClaimLabel(joinClaimStatusByProfile?.[row.profileId])}
                      </span>
                    </div>
                  </div>
                  {renderProfile(row)}
                </div>
              );
            })}
          </div>
        </>
  );
}
