import { Link } from "@tanstack/react-router";
import { CheckCircle } from "@phosphor-icons/react/ssr";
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
  const canRegister = !waiting && !joined && participation.canEdit && !locked;
  const profile = participation.memberProfile;
  return (
    <section className="plp-m-reg-panel" aria-label="Status pendaftaran tournament">
      <div className="plp-m-reg-head">
        {joined ? (
          <CheckCircle size={24} weight="fill" className="plp-m-reg-icon" aria-hidden />
        ) : null}
        <div>
          <p className="plp-m-slide-meta">Pendaftaran solo</p>
          <h2 className="plp-m-section-title">
            {waiting
              ? "Kamu masuk waiting list"
              : joined
                ? "Kamu sudah terdaftar"
                : "Daftar tournament"}
          </h2>
        </div>
      </div>
      <span className={`plp-m-status plp-m-status--${joined ? "success" : "neutral"}`}>
        {waiting ? "Waiting list" : joined ? "Peserta utama" : "Solo"}
      </span>
      <RoomTournamentSummaryCard summary={summary} />
      <p className="plp-m-body-secondary">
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
        <p className="plp-m-subheading">Nomor antrean: {participation.queueOrder ?? "—"}</p>
      )}
      {locked && (
        <p className="plp-m-feedback plp-m-feedback--warning plp-m-feedback-title">
          Roster terkunci. Hubungi admin untuk perubahan peserta.
        </p>
      )}
      {profile && (
        <div className="plp-m-reg-player">
          <p className="plp-m-subheading">{profile.ingameNickname}</p>
          <p className="plp-m-body-secondary">
            {profile.mainRole} · {profile.currentRank}
          </p>
        </div>
      )}
      {canRegister && participation.registrationBlocker && (
        <div className="plp-m-feedback plp-m-feedback--warning" role="alert">
          <p className="plp-m-feedback-title">{participation.registrationBlocker}</p>
          <p className="plp-m-body-secondary">
            Isi lewat Edit Profil. Perubahan aktif setelah disetujui admin, lalu balik ke sini buat
            daftar.
          </p>
        </div>
      )}
      <div className="plp-m-reg-actions">
        {canRegister && participation.registrationBlocker && (
          <Link to="/profile" className="plp-m-btn">
            Lengkapi Profil
          </Link>
        )}
        {canRegister && !participation.registrationBlocker && (
          <button
            type="button"
            className="plp-m-btn"
            onClick={() => void onRegister()}
            disabled={busy}
          >
            {busy ? "Mendaftar…" : "Daftar solo"}
          </button>
        )}
        {(waiting || joined) && participation.canLeave && !locked && (
          <button
            type="button"
            className="plp-m-btn plp-m-btn--danger"
            onClick={() => void onCancel()}
            disabled={busy}
          >
            Batalkan pendaftaran
          </button>
        )}
        {hasMatches && (
          <a href="#tournament-bracket" className="plp-m-btn plp-m-btn--secondary">
            Lihat jadwal & bracket
          </a>
        )}
      </div>
    </section>
  );
}
