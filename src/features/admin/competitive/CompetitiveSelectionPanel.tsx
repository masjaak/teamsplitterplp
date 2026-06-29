import { useMemo } from "react";
import type React from "react";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { formatRankWithStars } from "@/lib/rank-stars";
import type {
  CompetitiveSelectionPreviewRow,
  CompetitiveSelectionStatus,
} from "@/features/admin/competitive/types";

export function CompetitiveSelectionPanel({
  topN,
  onTopNChange,
  requested,
  onPreview,
  onRunSelection,
  onResetSelection,
  onOverride,
  rows,
  savedRows,
  disabled,
  saving,
}: {
  topN: number;
  onTopNChange: (value: number) => void;
  requested: boolean;
  onPreview: () => void;
  onRunSelection: () => void;
  onResetSelection: () => void;
  onOverride: (
    playerId: string,
    status: CompetitiveSelectionStatus,
    resetOverride?: boolean,
  ) => void;
  rows: CompetitiveSelectionPreviewRow[] | undefined;
  savedRows: CompetitiveSelectionPreviewRow[] | undefined;
  disabled: boolean;
  saving: boolean;
}) {
  const roleOrder = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner", "Flex"];
  const displayRows = savedRows && savedRows.length > 0 ? savedRows : rows;
  const grouped = useMemo(() => {
    const map = new Map<string, CompetitiveSelectionPreviewRow[]>();
    for (const row of displayRows ?? []) {
      const key =
        row.selectionStatus === "Needs Review"
          ? "Needs Review"
          : (row.roleUsed ?? row.mainRole ?? "Needs Review");
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    return map;
  }, [displayRows]);
  const orderedGroups = [
    ...roleOrder.filter((role) => grouped.has(role)),
    ...(grouped.has("Needs Review") ? ["Needs Review"] : []),
  ];

  return (
    <section className="mb-6">
      <div className="mb-3 grid gap-3 lg:grid-cols-[minmax(260px,1fr)_auto] lg:items-start">
        <div className="max-w-xl">
          <h2 className="text-lg font-semibold text-[var(--ink)]">Seleksi Kompetitif</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sortir pemain dari rank, role utama, dan role cadangan.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Role cadangan dipakai kalau slot role utama penuh.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-[auto_1fr] lg:flex lg:items-end lg:justify-end">
          <label className="text-xs font-semibold text-muted-foreground">
            Top per role
            <input
              type="number"
              min={1}
              max={10}
              value={topN}
              onChange={(e) => onTopNChange(Math.max(1, Number(e.target.value) || 1))}
              className="soft-input mt-1 h-10 w-24 px-3 py-2 text-sm"
              disabled={disabled}
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-3 lg:flex lg:items-center lg:justify-end">
            <button
              type="button"
              onClick={onPreview}
              disabled={disabled}
              className="btn-secondary h-10 w-full !px-4 text-sm disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              Preview Seleksi
            </button>
            <button
              type="button"
              onClick={onRunSelection}
              disabled={disabled || saving}
              className="soft-button-primary !min-h-10 w-full !px-4 !py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50 sm:!w-auto"
            >
              {saving ? "Menyimpan..." : "Simpan / Jalankan Seleksi"}
            </button>
            <button
              type="button"
              onClick={onResetSelection}
              disabled={disabled || saving || !savedRows?.length}
              className="btn-secondary h-9 w-full !px-3 !py-2 text-xs text-destructive disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              Reset Seleksi
            </button>
          </div>
        </div>
      </div>

      {!requested && !savedRows?.length ? (
        <CompetitiveEmptyCard>
          Klik Preview Seleksi untuk melihat kandidat per role.
        </CompetitiveEmptyCard>
      ) : displayRows === undefined ? (
        <div className="soft-card p-4">
          <div className="space-y-3">
            <div className="h-3 w-52 animate-pulse rounded bg-[var(--surface-frame)]" />
            <div className="h-3 w-80 max-w-full animate-pulse rounded bg-[var(--surface-frame)]" />
          </div>
        </div>
      ) : displayRows.length === 0 ? (
        <CompetitiveEmptyCard>Tidak ada player valid untuk preview seleksi.</CompetitiveEmptyCard>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {orderedGroups.map((role) => {
            const groupRows = grouped.get(role) ?? [];
            return (
              <div
                key={role}
                className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4"
              >
                <h3 className="text-sm font-semibold text-[var(--ink)]">{role}</h3>
                <ol className="mt-3 space-y-2">
                  {groupRows.map((row, index) => (
                    <CompetitiveSelectionRowItem
                      key={row.playerId}
                      row={row}
                      index={index}
                      hasSavedRows={Boolean(savedRows?.length)}
                      onOverride={onOverride}
                    />
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CompetitiveSelectionRowItem({
  row,
  index,
  hasSavedRows,
  onOverride,
}: {
  row: CompetitiveSelectionPreviewRow;
  index: number;
  hasSavedRows: boolean;
  onOverride: (
    playerId: string,
    status: CompetitiveSelectionStatus,
    resetOverride?: boolean,
  ) => void;
}) {
  const usedRoleLabel = row.selectionStatus === "Selected" ? (row.roleUsed ?? "—") : "—";
  const fallbackNote = row.fallbackUsed ? " · Masuk lewat role cadangan" : "";

  return (
    <li className="flex min-w-0 items-start justify-between gap-3 text-sm">
      <div className="min-w-0">
        <span className="text-muted-foreground">{row.rankPositionInRole ?? index + 1}.</span>{" "}
        <span className="font-medium text-[var(--ink)]">{row.nickname}</span>
        <span className="text-muted-foreground">
          {" "}
          - {formatRankWithStars(row.rank ?? "Rank belum diisi", row.rankStars)}
        </span>
        {row.manualEntrySource ? (
          <span className="ml-1 text-xs text-muted-foreground">({row.manualEntrySource})</span>
        ) : null}
        <div className="mt-0.5 text-xs text-muted-foreground">
          Main: {row.mainRoleSnapshot ?? row.mainRole ?? "—"} · Backup:{" "}
          {row.secondaryRoleSnapshot ?? row.secondaryRole ?? "—"} · Dipakai sebagai: {usedRoleLabel}
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">
          {row.selectionReason}
          {fallbackNote}
          {row.manualOverride ? " · override admin" : ""}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <SelectionStatusBadge status={row.selectionStatus} />
        {hasSavedRows ? (
          <SoftSelect
            value={row.selectionStatus}
            onValueChange={(value) => onOverride(row.playerId, value as CompetitiveSelectionStatus)}
            size="sm"
            align="end"
            triggerClassName="min-w-[104px]"
          >
            <SoftSelectItem value="Selected">Selected</SoftSelectItem>
            <SoftSelectItem value="Waitlist">Waitlist</SoftSelectItem>
            <SoftSelectItem value="Needs Review">Needs Review</SoftSelectItem>
          </SoftSelect>
        ) : null}
        {row.manualOverride ? (
          <button
            type="button"
            onClick={() => onOverride(row.playerId, row.selectionStatus, true)}
            className="text-[11px] font-semibold text-muted-foreground underline"
          >
            Reset Override
          </button>
        ) : null}
      </div>
    </li>
  );
}

function SelectionStatusBadge({ status }: { status: CompetitiveSelectionStatus }) {
  const className =
    status === "Selected"
      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
      : status === "Waitlist"
        ? "border-amber-300 bg-amber-50 text-amber-800"
        : "border-rose-300 bg-rose-50 text-rose-700";
  return (
    <span
      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${className}`}
    >
      {status}
    </span>
  );
}

function CompetitiveEmptyCard({ children }: { children: React.ReactNode }) {
  return <div className="soft-card p-5 text-center text-sm text-muted-foreground">{children}</div>;
}
