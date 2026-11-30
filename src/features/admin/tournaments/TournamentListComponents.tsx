import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowRight, RotateCcw, Trash2, X } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { purgeTestEvent, restoreEventFromTrash, trashEvent } from "@/lib/tournaments";
import {
  eventActionHref,
  formatEventTime,
  formatLabel,
  nextEventAction,
  quotaSummary,
  statusLabel,
  typeLabel,
  updatedAtLabel,
  waitingListLabel,
  type TournamentListRow,
} from "./TournamentListModel";

export function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5">
      <span className="text-xs font-semibold text-[var(--ink-secondary)]">{label}</span>
      {children}
    </label>
  );
}

export function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Hapus filter ${label}`}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--ink-muted)] hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      <span className="max-w-[240px] truncate">{label}</span>
      <X className="size-3.5 shrink-0" aria-hidden="true" />
    </button>
  );
}

/** Trash / restore for one event; the backend refuses events that already ran or have results. */
export function TrashToggle({ row }: { row: TournamentListRow }) {
  const [busy, setBusy] = useState(false);
  if (!row.room || ["ongoing", "completed"].includes(row.status)) return null;
  const roomId = row.roomId;
  const trashed = Boolean(row.deletedAt);

  async function run() {
    if (
      !trashed &&
      !window.confirm(
        `Pindahkan "${row.name}" ke Trash? Pendaftaran ditutup dan event hilang dari daftar aktif. Data tetap tersimpan dan bisa dipulihkan.`,
      )
    )
      return;
    setBusy(true);
    try {
      if (trashed) {
        await restoreEventFromTrash(roomId);
        toast.success("Event dipulihkan ke Arsip. Buka event untuk mengaktifkannya lagi.");
      } else {
        await trashEvent(roomId);
        toast.success("Event dipindahkan ke Trash.");
      }
    } catch (error) {
      toast.error(extractErrorMessage(error, "Aksi Trash gagal."));
    } finally {
      setBusy(false);
    }
  }

  async function purge() {
    if (
      !window.confirm(
        `Hapus permanen event uji "${row.name}"? Semua data event ini hilang dan tidak bisa dipulihkan.`,
      )
    )
      return;
    setBusy(true);
    try {
      await purgeTestEvent(row._id, roomId);
      toast.success("Event uji dihapus permanen.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menghapus event uji."));
    } finally {
      setBusy(false);
    }
  }

  const purgeButton = trashed && row.room.isTestEvent && (
    <Button type="button" size="sm" variant="ghost" onClick={() => void purge()} disabled={busy}>
      Hapus permanen
    </Button>
  );

  return (
    <>
      {purgeButton}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => void run()}
        disabled={busy}
        aria-label={trashed ? `Pulihkan ${row.name}` : `Hapus ${row.name}`}
      >
        {trashed ? <RotateCcw aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
        {trashed ? "Pulihkan" : "Hapus"}
      </Button>
    </>
  );
}

export function ActionLink({ row, className }: { row: TournamentListRow; className?: string }) {
  const action = nextEventAction(row);
  return (
    <Button asChild size="sm" className={className} variant="outline">
      <Link {...eventActionHref(row, action)}>
        {action.label} <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  );
}

export function QuotaSummary({ row }: { row: TournamentListRow }) {
  const quota = quotaSummary(row);
  return (
    <div>
      <p className="font-semibold tabular-nums">{quota.title}</p>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">{quota.detail}</p>
    </div>
  );
}

export function TournamentTableRow({ row }: { row: TournamentListRow }) {
  const timezone = row.room?.timezoneLabel ?? "WIB";
  const schedule = row.room?.matchAt
    ? formatEventTime(row.room.matchAt, timezone)
    : row.room?.matchTime
      ? `${row.room.matchTime} ${timezone}`
      : "Belum ditentukan";

  return (
    <tr className="border-b border-[var(--line)] last:border-0">
      <td className="max-w-[250px] px-3 py-4">
        <p className="break-words font-semibold">
          {row.name} {row.room?.isTestEvent && <Badge variant="outline">Event uji</Badge>}
        </p>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          {row.room?.title ?? "Room belum tersedia"} · {row.room?.roomCode ?? "—"}
        </p>
      </td>
      <td className="px-3 py-4">
        <Badge variant="outline">{typeLabel(row)}</Badge>
      </td>
      <td className="px-3 py-4">
        <Badge variant="outline">{statusLabel(row.status)}</Badge>
      </td>
      <td className="px-3 py-4">
        <QuotaSummary row={row} />
      </td>
      <td className="px-3 py-4 tabular-nums">{waitingListLabel(row)}</td>
      <td className="px-3 py-4">{formatLabel(row.formatPreset)}</td>
      <td className="px-3 py-4 text-xs">{schedule}</td>
      <td className="px-3 py-4 text-xs text-[var(--ink-muted)]">{updatedAtLabel(row.updatedAt)}</td>
      <td className="px-3 py-4">
        <div className="flex items-center gap-1">
          <ActionLink row={row} />
          <TrashToggle row={row} />
        </div>
      </td>
    </tr>
  );
}

export function TournamentEventCard({ row }: { row: TournamentListRow }) {
  const timezone = row.room?.timezoneLabel ?? "WIB";
  const schedule = row.room?.matchAt
    ? formatEventTime(row.room.matchAt, timezone)
    : row.room?.matchTime
      ? `${row.room.matchTime} ${timezone}`
      : "Belum ditentukan";

  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words font-semibold">
            {row.name} {row.room?.isTestEvent && <Badge variant="outline">Event uji</Badge>}
          </h3>
          <p className="mt-1 break-words text-xs text-[var(--ink-muted)]">
            {row.room?.title ?? "Room belum tersedia"} · {row.room?.roomCode ?? "—"}
          </p>
        </div>
        <Badge variant="outline">{statusLabel(row.status)}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 text-sm">
        <div>
          <dt className="text-xs text-[var(--ink-muted)]">Tipe</dt>
          <dd className="mt-1 font-medium">{typeLabel(row)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--ink-muted)]">Pendaftaran</dt>
          <dd className="mt-1 font-medium">
            {row.registration?.state === "open" ? "Dibuka" : "Ditutup"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--ink-muted)]">Kuota utama</dt>
          <dd className="mt-1">
            <QuotaSummary row={row} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--ink-muted)]">Waiting list</dt>
          <dd className="mt-1 font-medium tabular-nums">{waitingListLabel(row)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-xs text-[var(--ink-muted)]">Format · Jadwal</dt>
          <dd className="mt-1 break-words">
            {formatLabel(row.formatPreset)} · {schedule}
          </dd>
        </div>
      </dl>
      <div className="mt-auto flex items-center gap-2 pt-4">
        <ActionLink row={row} className="flex-1" />
        <TrashToggle row={row} />
      </div>
    </article>
  );
}

export function LoadingTableRow() {
  return (
    <tr aria-label="Memuat event">
      <td colSpan={9} className="px-4 py-8 text-center text-sm text-[var(--ink-muted)]">
        Memuat event…
      </td>
    </tr>
  );
}

export function LoadingEventCards() {
  return (
    <div className="col-span-full rounded-xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--ink-muted)]">
      Memuat event…
    </div>
  );
}
