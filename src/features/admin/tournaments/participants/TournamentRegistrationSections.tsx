import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TournamentData } from "../model/types";

export function TournamentWaitlistSection({
  rows,
  mainCount,
  capacity,
  tournamentStatus,
  rosterStatus,
  saving,
  onPromote,
}: {
  rows: TournamentData["playerCandidates"];
  mainCount: number;
  capacity: number;
  tournamentStatus: string;
  rosterStatus?: "pending" | "review" | "locked";
  saving: boolean;
  onPromote: (playerId: string, reason?: string) => Promise<void>;
}) {
  const [bypassId, setBypassId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const vacancy = Math.max(0, capacity - mainCount);
  const available =
    vacancy > 0 &&
    rosterStatus !== "locked" &&
    ["registration_open", "registration_closed"].includes(tournamentStatus);
  const queueHeadId = rows[0]?._id;

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Waiting list</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Promosi manual saja. Waitlist tidak mengisi kuota utama dan tidak masuk bracket sebelum
            dipromosikan.
          </p>
        </div>
        <Badge variant="outline">
          {rows.length} antre · {mainCount}/{capacity} utama
        </Badge>
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] p-4 text-sm text-[var(--ink-muted)]">
          Belum ada pendaftar di waiting list.
        </p>
      ) : (
        <ol className="mt-4 space-y-2">
          {rows.map((player, index) => {
            const eligible = player.isValid && player.eligible !== false;
            const isHead = player._id === queueHeadId;
            const bypassing = bypassId === player._id;
            return (
              <li
                key={player._id}
                className="grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    #{player.tournamentQueueOrder ?? index + 1} · {player.nickname || player.name}
                  </p>
                  <p className="truncate text-xs text-[var(--ink-muted)]">
                    {player.rank} · {player.mainRole}
                    {player.secondaryRole ? ` / ${player.secondaryRole}` : ""}
                  </p>
                  {!eligible && (
                    <p className="mt-1 text-xs text-[var(--danger)]">
                      Profil perlu diperiksa sebelum promosi.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isHead ? (
                    <Button
                      size="sm"
                      onClick={() => void onPromote(player._id)}
                      disabled={!available || !eligible || saving}
                    >
                      Promosikan antrean terdepan
                    </Button>
                  ) : bypassing ? (
                    <div className="flex w-full flex-col gap-2 sm:w-72">
                      <Input
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        maxLength={500}
                        placeholder="Alasan melewati antrean"
                        aria-label={`Alasan promosi ${player.nickname || player.name}`}
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setBypassId(null);
                            setReason("");
                          }}
                        >
                          Batal
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => void onPromote(player._id, reason.trim())}
                          disabled={!available || !eligible || !reason.trim() || saving}
                        >
                          Promosikan
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setBypassId(player._id);
                        setReason("");
                      }}
                      disabled={!available || !eligible || saving}
                    >
                      Lewati antrean…
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {!available && rows.length > 0 && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          {rosterStatus === "locked"
            ? "Roster sudah dikunci; gunakan alur substitusi."
            : vacancy === 0
              ? "Belum ada slot kosong di kuota utama."
              : "Promosi belum tersedia pada tahap event ini."}
        </p>
      )}
    </section>
  );
}

export function IndividualRosterLockSection({
  selectedCount,
  capacity,
  rosterStatus,
  tournamentStatus,
  saving,
  onLock,
}: {
  selectedCount: number;
  capacity: number;
  rosterStatus: "pending" | "review" | "locked";
  tournamentStatus: string;
  saving: boolean;
  onLock: () => Promise<void>;
}) {
  const locked = rosterStatus === "locked";
  const canLock =
    !locked &&
    rosterStatus === "pending" &&
    tournamentStatus === "registration_closed" &&
    selectedCount === capacity;
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Roster 1vs1</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {selectedCount}/{capacity} pemain terpilih. Waitlist tidak dihitung sebagai entrant.
          </p>
        </div>
        <Badge variant={locked ? "default" : "outline"}>
          {locked ? "Roster terkunci" : "Belum dikunci"}
        </Badge>
      </div>
      {!locked && (
        <Button className="mt-4" onClick={() => void onLock()} disabled={!canLock || saving}>
          {saving ? "Memproses…" : "Kunci roster 1vs1"}
        </Button>
      )}
      {!locked && selectedCount !== capacity && (
        <p className="mt-2 text-xs text-[var(--ink-muted)]">
          Kuota harus penuh sebelum roster dikunci.
        </p>
      )}
    </section>
  );
}
