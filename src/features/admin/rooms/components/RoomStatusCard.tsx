import { formatRoomSchedule, type EffectiveStatus } from "@/lib/roomTime";
import type { Room } from "@/lib/rooms";
import { roomCapacityLabel } from "@/lib/room-capacity";

export function RoomStatusCard({
  room,
  state,
  validCount,
}: {
  room: Room;
  state: EffectiveStatus | null;
  validCount: number;
}) {
  const isOpen = state?.effectiveStatus === "Open";
  const reasonLabel: Record<string, string> = {
    open: "Pendaftaran terbuka.",
    manual_closed: "Ditutup manual oleh admin.",
    archived: "Room sudah di-archive.",
    quota_full: "Slot mabar sudah penuh.",
    deadline_passed: "Sudah lewat deadline pendaftaran.",
    match_started: "Jam main sudah dimulai.",
  };

  return (
    <section className="mb-6 soft-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Status Pendaftaran
          </div>
          <div className="mt-1 text-lg font-semibold">
            <span className={isOpen ? "text-foreground" : "text-destructive"}>
              {isOpen ? "Open" : "Closed"}
            </span>
          </div>
          {state && (
            <div className="mt-1 text-xs text-muted-foreground">
              {reasonLabel[state.reason] ?? "—"}
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <StatusItem label="Kuota" value={roomCapacityLabel(room, validCount)} />
        <StatusItem
          label="Deadline"
          value={
            room.registrationDeadlineAt
              ? formatRoomSchedule(room.registrationDeadlineAt, room.timezoneLabel)
              : `${room.registrationDeadline} WIB`
          }
        />
        <StatusItem
          label="Jam Main"
          value={
            room.matchAt
              ? formatRoomSchedule(room.matchAt, room.timezoneLabel)
              : `${room.matchTime} WIB`
          }
        />
        <StatusItem label="Zona Waktu" value={room.timezoneLabel ?? "WIB"} />
      </div>
      {!room.matchAt && (
        <p className="mt-3 text-xs text-muted-foreground">
          Room lama belum memakai jadwal real-time. Update jadwal room agar status lebih akurat.
        </p>
      )}
    </section>
  );
}

function StatusItem({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "destructive";
}) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-0.5 font-medium ${tone === "destructive" ? "text-destructive" : ""}`}>
        {value}
      </div>
    </div>
  );
}
