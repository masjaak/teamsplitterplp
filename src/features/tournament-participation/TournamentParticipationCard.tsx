import { guestTournamentParticipation } from "./types";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useClerk, useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { TeamLogo } from "@/components/ui/team-badge";
import { extractErrorMessage, getDomainErrorCode } from "@/lib/errors";
import type { BracketMatchRow } from "@/lib/brackets";

import { TournamentSoloRegistrationStatus } from "./TournamentSoloRegistrationStatus";
import { RoomTournamentSummaryCard } from "./RoomTournamentSummaryCard";
import type {
  MemberPickerOption,
  RoomTournamentSummary,
  TournamentParticipationView,
} from "./types";

export function TournamentParticipationCard({
  room,
  roomCode,
  matches,
}: {
  room: { id: string };
  roomCode: string;
  matches: BracketMatchRow[];
}) {
  const { user, isLoaded } = useUser();
  const { openSignIn } = useClerk();
  const joinSolo = useMutation(anyApi.tournamentParticipation.joinTournamentSolo);
  const joinParty = useMutation(anyApi.tournamentParticipation.joinTournamentWithParty);
  const leaveTournament = useMutation(anyApi.tournamentParticipation.leaveTournament);
  const tournamentSummary = useQuery(
    anyApi.roomTournamentSummary.getForRoom,
    room.id ? { roomId: room.id as never } : "skip",
  ) as RoomTournamentSummary | null | undefined;

  const participation = useQuery(
    anyApi.tournamentParticipation.getMyTournamentParticipation,
    isLoaded && user
      ? {
          clerkUserId: user.id,
          roomId: room.id as never,
        }
      : "skip",
  ) as TournamentParticipationView | undefined;
  const participationView = user ? participation : guestTournamentParticipation;

  const [partyOpen, setPartyOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<"solo" | "party" | "leave" | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!participation || participation.participationMode !== "party") return;
    setSelected(participation.preferredTeammates.map((m) => m._id));
  }, [participation]);

  useEffect(() => {
    if (!participation?.teamJoinEnabled) setPartyOpen(false);
  }, [participation?.teamJoinEnabled]);

  const options = useQuery(
    anyApi.tournamentParticipation.listMemberPickerOptions,
    isLoaded && user && partyOpen
      ? {
          clerkUserId: user.id,
          roomId: room.id as never,
          search: memberSearch.trim() || undefined,
        }
      : "skip",
  ) as MemberPickerOption[] | undefined;

  const teamLocked =
    participationView?.tournamentMode === "team" && participationView.status === "assigned";
  const maxFriends = 4;
  const lifecycleExpectation = participationView?.participant
    ? { expectedActive: participationView.participant.isValid }
    : {};

  const submitSolo = async () => {
    if (!user || busyRef.current) return;
    busyRef.current = true;
    setBusy("solo");
    try {
      const result = await joinSolo({
        clerkUserId: user.id,
        roomId: room.id as never,
        ...lifecycleExpectation,
      });
      setPartyOpen(false);
      setSelected([]);
      toast.success(
        result?.registrationState === "waitlist"
          ? `Pendaftaran masuk waiting list · antrean ${result.queueOrder ?? "—"}.`
          : participationView?.tournamentMode === "individual"
            ? "Pendaftaran individu berhasil. Pantau jadwal pertandingan."
            : "Siap pak, lu masuk pool solo. Nanti tinggal tunggu pembagian team.",
      );
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal masuk pool solo."));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const submitParty = async () => {
    if (!user || busyRef.current) return;
    busyRef.current = true;
    setBusy("party");
    try {
      await joinParty({
        clerkUserId: user.id,
        roomId: room.id as never,
        selectedMemberIds: selected as never,
        ...lifecycleExpectation,
      });
      setPartyOpen(false);
      toast.success("Pilihan temen mabar disimpan. Admin/system bakal coba masukin satu team.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan pilihan temen."));
      // Race safety: admin may have turned team join OFF between the time
      // the member opened the picker and pressed submit. Recover the draft
      // to solo and let the reactive query refresh the effective setting.
      if (
        ["TEAM_JOIN_DISABLED", "TOURNAMENT_PARTY_NOT_ALLOWED"].includes(getDomainErrorCode(e) ?? "")
      ) {
        setPartyOpen(false);
        setSelected([]);
      }
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const leave = async () => {
    if (
      !user ||
      busyRef.current ||
      !confirm("Keluar dari turney ini pak? Data lu keluar dari pool aktif.")
    ) {
      return;
    }
    busyRef.current = true;
    setBusy("leave");
    try {
      await leaveTournament({ clerkUserId: user.id, roomId: room.id as never });
      setPartyOpen(false);
      setSelected([]);
      toast.success("Lu sudah keluar dari turney ini.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal keluar dari turney."));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const toggleMember = (id: string) => {
    if (busyRef.current) return;
    setSelected((current) => {
      if (current.includes(id)) return current.filter((x) => x !== id);
      if (current.length >= maxFriends) {
        toast.warning(`Maksimal pilih ${maxFriends} temen mabar.`);
        return current;
      }
      return [...current, id];
    });
  };

  if (!isLoaded || participationView === undefined) {
    return (
      <section className="soft-card p-6 text-sm text-[var(--ink-muted)] sm:p-7">
        Memuat status turney...
      </section>
    );
  }

  if (!user || !participationView.isLoggedIn) {
    return (
      <section className="soft-card p-6 sm:p-7">
        <p className="eyebrow">Masuk Turney</p>
        <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Login dulu pak</h2>
        <RoomTournamentSummaryCard summary={tournamentSummary} />
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Biar bisa ikut turney, cek jadwal, dan dapet notif match.
        </p>
        <button
          type="button"
          onClick={() => openSignIn({ fallbackRedirectUrl: `/room/${roomCode}` })}
          className="soft-button-primary mt-5"
        >
          Login dengan Gmail
        </button>
        <a
          href={`/sign-up?redirectTo=${encodeURIComponent(`/room/${roomCode}`)}`}
          className="soft-button-secondary mt-2 inline-flex w-full justify-center"
        >
          Daftar pakai email
        </a>
      </section>
    );
  }

  if (participationView.status === "missing_profile") {
    return (
      <section className="soft-card p-6 sm:p-7">
        <p className="eyebrow">Profil Member</p>
        <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Lengkapi profil dulu pak</h2>
        <RoomTournamentSummaryCard summary={tournamentSummary} />
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Cukup isi data member PLP sekali aja. Habis itu ikut turney tinggal pilih cara masuk.
        </p>
        <a
          href={`/complete-profile?redirectTo=${encodeURIComponent(`/room/${roomCode}`)}`}
          className="soft-button-primary mt-5 inline-flex justify-center"
        >
          Lengkapi Profil
        </a>
      </section>
    );
  }

  if (teamLocked) {
    const teamIdentity =
      participationView.team?.catalogIdentity ??
      participationView.team?.teamName ??
      participationView.assignedTeam ??
      "Team";
    return (
      <section className="soft-card p-6 sm:p-7">
        <p className="eyebrow">Masuk Turney</p>
        <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Team Kamu</h2>
        <RoomTournamentSummaryCard summary={tournamentSummary} />
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Tinggal siap-siap match pak. Kalau mau ubah, hubungi admin.
        </p>
        <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
          <div className="flex items-center gap-3">
            <TeamLogo team={teamIdentity} size="md" />
            <div>
              <p className="text-xs text-[var(--ink-muted)]">Nama Team</p>
              <p className="font-bold text-[var(--ink)]">
                {participationView.team?.teamName ?? participationView.assignedTeam}
              </p>
              {participationView.team && (
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {participationView.team.rosterCount}/{participationView.team.teamSize} member
                </p>
              )}
            </div>
          </div>
          {participationView.team && (
            <div className="mt-4 border-t border-[var(--line)] pt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Roster Team
              </p>
              <ul className="mt-2 space-y-1 text-sm text-[var(--ink-secondary)]">
                {participationView.team.roster.map((member) => (
                  <li key={`${member.displayName}-${member.isCurrentMember ? "me" : "member"}`}>
                    {member.displayName}
                    {member.assignedRole ? ` · ${member.assignedRole}` : " · Role belum tersedia"}
                    {member.isCurrentMember && (
                      <span className="ml-2 text-xs font-semibold text-[var(--action)]">Kamu</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <a href="#daftar-player" className="soft-button-secondary inline-flex justify-center">
            Lihat Team
          </a>
          <Link to="/jadwal" className="soft-button-primary inline-flex justify-center">
            Cek Jadwal
          </Link>
        </div>
      </section>
    );
  }

  if (participationView.registrationPolicy === "solo_v2") {
    return (
      <TournamentSoloRegistrationStatus
        participation={participationView}
        summary={tournamentSummary}
        busy={busy !== null}
        onRegister={submitSolo}
        onCancel={leave}
        hasMatches={matches.length > 0}
      />
    );
  }

  const joined = participationView.status === "joined";
  const partyMode =
    joined &&
    participationView.tournamentMode === "team" &&
    participationView.participationMode === "party";
  const cancelled = participationView.status === "cancelled";
  // The server reports this as enabled only when both tournament mode is team
  // and the persisted room toggle allows party registration. Missing state fails closed.
  const teamJoinAllowed =
    participationView.tournamentMode === "team" && participationView.teamJoinEnabled === true;

  return (
    <section className="soft-card p-6 sm:p-7">
      <p className="eyebrow">Masuk Turney</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">
        {partyMode
          ? "Lu Ikut Bareng Temen"
          : joined
            ? participationView.tournamentMode === "individual"
              ? "Lu Sudah Terdaftar"
              : "Lu Sudah Masuk Pool Solo"
            : "Pilih Cara Ikut Turney"}
      </h2>
      <RoomTournamentSummaryCard summary={tournamentSummary} />
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">
        {partyMode
          ? "Admin/system bakal coba masukin lu bareng pilihan temen di bawah."
          : joined
            ? participationView.tournamentMode === "individual"
              ? "Pendaftaran individu lu sudah aktif. Pantau jadwal dan notif turney ya pak."
              : !participationView.team
                ? participationView.legacyRoomTeamLocked
                  ? "Menunggu pembagian tim turnamen dari admin. Team room sebelumnya sudah dibentuk; hubungi admin jika perlu perubahan."
                  : "Menunggu pembagian tim dari admin."
                : "Team lu sudah siap. Pantau jadwal dan notif turney ya pak."
            : cancelled
              ? "Lu lagi belum ikut turney ini. Mau masuk lagi?"
              : !participationView.canEdit
                ? "Pendaftaran turnamen sedang ditutup."
                : participationView.tournamentMode === "individual"
                  ? "Turnamen ini memakai mode individual. Lu mendaftar sebagai peserta sendiri."
                  : teamJoinAllowed
                    ? "Mau masuk pool solo atau bareng temen mabar?"
                    : "Turnamen ini hanya membuka pendaftaran solo."}
      </p>

      {participationView.memberProfile && (
        <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm">
          <p className="font-bold text-[var(--ink)]">
            {participationView.memberProfile.ingameNickname}
          </p>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            {participationView.memberProfile.mainRole} ·{" "}
            {participationView.memberProfile.currentRank}
          </p>
        </div>
      )}

      {partyMode && participationView.preferredTeammates.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Temen pilihan
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {participationView.preferredTeammates.map((m) => (
              <span
                key={m._id}
                className="rounded-full border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-1 text-xs font-semibold text-[var(--ink-secondary)]"
              >
                {m.ingameNickname}
              </span>
            ))}
          </div>
        </div>
      )}

      {participationView.canEdit && (
        <div className={teamJoinAllowed ? "mt-5 grid gap-2 sm:grid-cols-2" : "mt-5"}>
          <button
            type="button"
            onClick={submitSolo}
            disabled={busy !== null}
            className={joined && !partyMode ? "soft-button-secondary" : "soft-button-primary"}
          >
            {busy === "solo" ? "Nyimpen..." : partyMode ? "Ubah Jadi Solo" : "Ikut Solo"}
          </button>
          {teamJoinAllowed && (
            <button
              type="button"
              onClick={() => setPartyOpen((v) => !v)}
              disabled={busy !== null}
              className="soft-button-secondary"
            >
              {partyMode ? "Edit Temen" : joined ? "Ubah Jadi Bareng Temen" : "Bareng Temen"}
            </button>
          )}
        </div>
      )}

      {partyOpen && (
        <div className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
          <h3 className="font-bold text-[var(--ink)]">Pilih Temen Mabar</h3>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            Maksimal pilih 4 orang. Pilihan ini tidak mendaftarkan mereka otomatis; temanmu perlu
            daftar sendiri agar masuk pool turnamen.
          </p>
          <input
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder="Cari nickname atau nama..."
            className="soft-input mt-3 w-full"
          />
          <div className="mt-3 max-h-72 space-y-2 overflow-auto pr-1">
            {options === undefined ? (
              <p className="py-4 text-center text-sm text-[var(--ink-muted)]">Memuat member...</p>
            ) : options.length === 0 ? (
              <p className="py-4 text-center text-sm text-[var(--ink-muted)]">
                Belum ada member lain yang bisa dipilih.
              </p>
            ) : (
              options.map((m) => {
                const active = selected.includes(m._id);
                return (
                  <button
                    key={m._id}
                    type="button"
                    onClick={() => toggleMember(m._id)}
                    disabled={busy !== null}
                    className={
                      "flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 " +
                      (active
                        ? "border-[var(--action)] bg-[var(--action)]/10"
                        : "border-[var(--line)] bg-white/60 hover:bg-white")
                    }
                  >
                    <span>
                      <span className="block text-sm font-bold text-[var(--ink)]">
                        {m.ingameNickname}
                      </span>
                      <span className="block text-xs text-[var(--ink-muted)]">
                        {m.mainRole} · {m.currentRank}
                        {m.joinedThisTournament ? " · sudah ikut" : " · prefer"}
                      </span>
                    </span>
                    <span
                      className={
                        "grid h-5 w-5 place-items-center rounded-full border text-[11px] font-bold " +
                        (active
                          ? "border-[var(--action)] bg-[var(--action)] text-white"
                          : "border-[var(--line-strong)] text-transparent")
                      }
                    >
                      ✓
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <button
            type="button"
            onClick={submitParty}
            disabled={busy !== null || selected.length === 0}
            className="soft-button-primary mt-4 w-full disabled:opacity-50"
          >
            {busy === "party" ? "Nyimpen..." : "Simpan Pilihan"}
          </button>
        </div>
      )}

      {joined && participationView.canLeave && (
        <button
          type="button"
          onClick={leave}
          disabled={busy !== null}
          className="soft-button-destructive mt-4"
        >
          {busy === "leave" ? "Keluar..." : "Keluar dari Turney"}
        </button>
      )}

      {!joined && !cancelled && (
        <p className="mt-4 text-xs text-[var(--ink-muted)]">
          {participationView.tournamentMode === "individual"
            ? "Pendaftaran lu sebagai peserta individual."
            : "Pilihan ini buat bantu admin/system bagi team. Masih bisa diubah sebelum team dikunci."}
        </p>
      )}
      {matches.length > 0 && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Jadwal match sudah tersedia di bawah.
        </p>
      )}
    </section>
  );
}
