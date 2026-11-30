import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowRight, RotateCcw, Trash2, X } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { restoreEventFromTrash, trashEvent } from "@/lib/tournaments";
import { EventPurgeDialog } from "@/components/admin/EventPurgeDialog";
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
  const [purging, setPurging] = useState(false);
  // Test events may be trashed at any stage; real events with results are archived instead.
  if (!row.room || (!row.room.isTestEvent && ["ongoing", "completed"].includes(row.status)))
    return null;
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

  const purgeButton = trashed && row.room.isTestEvent && (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      onClick={() => setPurging(true)}
      disabled={busy}
    >
      Hapus permanen
    </Button>
  );

  return (
    <>
      {purging && <EventPurgeDialog roomId={roomId} onClose={() => setPurging(false)} />}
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

function scheduleLabel(row: TournamentListRow) {
  const timezone = row.room?.timezoneLabel ?? "WIB";
  if (row.room?.matchAt) return formatEventTime(row.room.matchAt, timezone);
  return row.room?.matchTime ? `${row.room.matchTime} ${timezone}` : "Belum ditentukan";
}

/** Event column: identity first, then the room, type, format and schedule it runs on. */
export function EventCell({ row }: { row: TournamentListRow }) {
  return (
    <>
      <p className="break-words">
        {row.name} {row.room?.isTestEvent && <Badge variant="outline">Event uji</Badge>}
      </p>
      <p className="mt-1 break-words text-xs font-normal text-[var(--ink-secondary)]">
        {row.room?.title ?? "Room belum tersedia"} · {row.room?.roomCode ?? "—"}
      </p>
      <p className="mt-1 break-words text-xs font-normal text-[var(--ink-secondary)]">
        {typeLabel(row)} · {formatLabel(row.formatPreset)} · {scheduleLabel(row)} · Diperbarui{" "}
        {updatedAtLabel(row.updatedAt)}
      </p>
    </>
  );
}

/** Lifecycle column: status, then the quota and waiting list that drive the next step. */
export function LifecycleCell({ row }: { row: TournamentListRow }) {
  const quota = quotaSummary(row);
  return (
    <>
      <span className="text-[var(--ink)]">{statusLabel(row.status)}</span>
      <span className="mt-1 block text-xs tabular-nums">
        {quota.title} · {quota.detail}
      </span>
      <span className="mt-1 block text-xs tabular-nums">
        Pendaftaran {row.registration?.state === "open" ? "dibuka" : "ditutup"} · Waiting list{" "}
        {waitingListLabel(row)}
      </span>
    </>
  );
}

export function NextStepCell({ row }: { row: TournamentListRow }) {
  return (
    <>
      <ActionLink row={row} className="max-md:w-full" />
      <TrashToggle row={row} />
    </>
  );
}

const SECTIONS = [
  ["/admin/tournaments", "Daftar event"],
  ["/admin/tournaments/rooms", "Room pendaftaran"],
  ["/admin/tournaments/legacy-tools", "Legacy tools"],
] as const;

/** Turnamen V01.1 section links (WUBX0): list, registration rooms, legacy tools. */
export function TournamentSectionNav({ current }: { current: (typeof SECTIONS)[number][0] }) {
  return (
    <nav
      aria-label="Bagian turnamen"
      data-ui-role="tournament-section-nav"
      className="flex flex-wrap gap-2"
    >
      {SECTIONS.map(([to, label]) => (
        <Button key={to} asChild variant={to === current ? "default" : "outline"}>
          <Link to={to} aria-current={to === current ? "page" : undefined}>
            {label}
          </Link>
        </Button>
      ))}
    </nav>
  );
}
