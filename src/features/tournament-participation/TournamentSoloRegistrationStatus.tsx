import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RoomTournamentSummaryCard } from "./RoomTournamentSummaryCard";
import type { RoomTournamentSummary, TournamentParticipationView } from "./types";

export function TournamentSoloRegistrationStatus({
  participation,
  summary,
  busy,
  onRegister,
  onCancel,
  hasMatches,
}: {
  participation: TournamentParticipationView;
  summary: RoomTournamentSummary | null | undefined;
  busy: boolean;
  onRegister: () => Promise<void>;
  onCancel: () => Promise<void>;
  hasMatches: boolean;
}) {
  const waiting = participation.status === "waitlisted";
  const joined = participation.status === "joined";
  const locked = participation.rosterStatus === "locked";
  const profile = participation.memberProfile;
  return (
    <section className="soft-card p-4 sm:p-6" aria-label="Status pendaftaran tournament">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Pendaftaran solo</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">
            {waiting
              ? "Kamu masuk waiting list"
              : joined
                ? "Kamu sudah terdaftar"
                : "Daftar tournament"}
          </h2>
        </div>
        <Badge variant="outline">
          {waiting ? "Waiting list" : joined ? "Peserta utama" : "Solo"}
        </Badge>
      </div>
      <RoomTournamentSummaryCard summary={summary} />
      <p className="mt-3 text-sm text-[var(--ink-secondary)]">
        {waiting
          ? "Kuota utama penuh. Admin memilih peserta untuk promosi saat ada tempat kosong. Promosi tidak otomatis."
          : joined
            ? participation.tournamentMode === "team"
              ? "Kamu berada di kuota utama. Tunggu pembagian dan persetujuan team dari admin."
              : "Kamu berada di kuota utama sebagai peserta individual. Pantau jadwal pertandingan."
            : participation.canEdit
              ? "Daftar sebagai satu pemain. Jika kuota utama penuh, pendaftaran masuk waiting list."
              : "Pendaftaran sedang ditutup."}
      </p>
      {waiting && (
        <p className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-sm font-semibold">
          Nomor antrean: {participation.queueOrder ?? "—"}
        </p>
      )}
      {locked && (
        <p className="mt-3 text-sm font-semibold">
          Roster terkunci. Hubungi admin untuk perubahan peserta.
        </p>
      )}
      {profile && (
        <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-sm">
          <p className="font-semibold">{profile.ingameNickname}</p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {profile.mainRole} · {profile.currentRank}
          </p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {!waiting && !joined && participation.canEdit && !locked && (
          <Button onClick={() => void onRegister()} disabled={busy}>
            {busy ? "Mendaftar…" : "Daftar solo"}
          </Button>
        )}
        {(waiting || joined) && participation.canLeave && !locked && (
          <Button variant="destructive" onClick={() => void onCancel()} disabled={busy}>
            Batalkan pendaftaran
          </Button>
        )}
        {hasMatches && (
          <Button asChild variant="outline">
            <a href="#tournament-bracket">Lihat jadwal & bracket</a>
          </Button>
        )}
      </div>
    </section>
  );
}
