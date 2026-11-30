import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useClerk, useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import {
  SquadForm,
  SquadLogo,
  type IncomingInvitation,
  type InviteStatus,
  type MySquad,
} from "./SquadRegistrationForm";

const STATUS_LABEL = {
  draft: "Menunggu konfirmasi pemain",
  pending: "Menunggu review admin",
  held: "Ditahan",
  approved: "Disetujui — squad masuk turnamen",
  rejected: "Ditolak",
} as const;

const ROLE_LABEL = { player: "Pemain Utama", substitute: "Pemain Cadangan" } as const;
const INVITE_LABEL: Record<InviteStatus, string> = {
  pending: "Menunggu",
  accepted: "Diterima",
  rejected: "Ditolak",
  revoked: "Dibatalkan",
  expired: "Kedaluwarsa",
};

const formatDeadline = (ms: number) =>
  new Date(ms).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

async function run(action: () => Promise<unknown>, success: string) {
  try {
    await action();
    toast.success(success);
  } catch (error) {
    toast.error(extractErrorMessage(error, "Aksi gagal."));
  }
}

/** Reusable invitation card: the invited member accepts or declines in place. */
export function SquadInvitationCard({ invitation }: { invitation: IncomingInvitation }) {
  const respond = useMutation(anyApi.tournamentSquads.respondInvitation);
  const [busy, setBusy] = useState(false);
  const act = async (accept: boolean) => {
    setBusy(true);
    await run(
      () => respond({ squadId: invitation.squadId as never, accept }),
      accept ? "Undangan diterima. Lu sekarang bagian dari squad." : "Undangan ditolak.",
    );
    setBusy(false);
  };
  const expired = invitation.status === "expired";
  return (
    <div className="plp-m-reg-panel" data-testid="squad-invitation">
      <div className="plp-m-squad-head">
        <SquadLogo url={invitation.logoUrl} name={invitation.squadName} />
        <div>
          <h2 className="plp-m-section-title">Undangan {invitation.squadName}</h2>
          <p className="plp-m-status plp-m-status--neutral">{ROLE_LABEL[invitation.role]}</p>
        </div>
      </div>
      <p className="plp-m-body-secondary">
        Kamu diundang oleh {invitation.captainName} untuk bergabung dengan {invitation.squadName}{" "}
        sebagai {ROLE_LABEL[invitation.role]} di {invitation.eventName}.
      </p>
      {invitation.matchAt && (
        <p className="plp-m-slide-meta">Jadwal: {formatDeadline(Date.parse(invitation.matchAt))}</p>
      )}
      <p className="plp-m-slide-meta">
        {expired
          ? "Undangan kedaluwarsa. Minta PIC mengirim ulang."
          : `Jawab sebelum ${formatDeadline(invitation.expiresAt)}`}
      </p>
      {!expired && (
        <div className="plp-m-reg-actions">
          <button type="button" className="plp-m-btn" disabled={busy} onClick={() => act(true)}>
            Terima Undangan
          </button>
          <button
            type="button"
            className="plp-m-btn plp-m-btn--secondary"
            disabled={busy}
            onClick={() => act(false)}
          >
            Tolak Undangan
          </button>
        </div>
      )}
    </div>
  );
}

export function SquadRegistrationCard({
  roomId,
  tournamentId,
}: {
  roomId: string;
  tournamentId: string;
}) {
  const { user, isLoaded } = useUser();
  const { openSignIn } = useClerk();
  const mine = useQuery(
    anyApi.tournamentSquads.getMine,
    isLoaded && user ? { tournamentId: tournamentId as never } : "skip",
  ) as MySquad | undefined;

  if (!isLoaded) return <p className="plp-m-body-secondary">Memuat...</p>;
  if (!user) {
    return (
      <div className="plp-m-reg-panel">
        <h2 className="plp-m-section-title">Daftar Squad</h2>
        <p className="plp-m-body-secondary">Kapten squad masuk dulu untuk mendaftarkan squad.</p>
        <button type="button" className="plp-m-btn" onClick={() => openSignIn()}>
          Masuk
        </button>
      </div>
    );
  }
  if (mine === undefined) return <p className="plp-m-body-secondary">Memuat squad...</p>;
  if (!mine.eligible) {
    return (
      <div className="plp-m-reg-panel plp-m-body-secondary">
        Pendaftaran squad khusus member PLP terverifikasi dan aktif.
      </div>
    );
  }
  return (
    <>
      {mine.invitations.map((invitation) => (
        <SquadInvitationCard key={invitation.squadId} invitation={invitation} />
      ))}
      <SquadPanel roomId={roomId} tournamentId={tournamentId} mine={mine} />
    </>
  );
}

function SquadPanel({
  roomId,
  tournamentId,
  mine,
}: {
  roomId: string;
  tournamentId: string;
  mine: Extract<MySquad, { eligible: true }>;
}) {
  const [editing, setEditing] = useState(false);
  const squad = mine.squad;
  const withdraw = useMutation(anyApi.tournamentSquads.withdraw);
  const dispute = useMutation(anyApi.tournamentSquads.disputeRoster);
  const respond = useMutation(anyApi.tournamentSquads.respondInvitation);
  const finalize = useMutation(anyApi.tournamentSquads.finalize);
  const resend = useMutation(anyApi.tournamentSquads.resendInvitation);
  const slotsLeft = mine.capacity === null ? null : Math.max(0, mine.capacity - mine.approvedCount);

  if (!squad && !editing && mine.invitations.length > 0) return null;
  if (!squad || editing) {
    if (!mine.canEdit) {
      return (
        <p className="plp-m-reg-panel plp-m-body-secondary">Pendaftaran squad sudah ditutup.</p>
      );
    }
    return (
      <SquadForm
        roomId={roomId}
        tournamentId={tournamentId}
        mine={mine}
        onDone={() => setEditing(false)}
      />
    );
  }

  return (
    <div className="plp-m-reg-panel">
      <div className="plp-m-squad-head">
        <SquadLogo url={squad.logoUrl} name={squad.name} />
        <div>
          <h2 className="plp-m-section-title">{squad.name}</h2>
          <p
            className={`plp-m-status ${squad.status === "approved" ? "plp-m-status--success" : "plp-m-status--neutral"}`}
          >
            {STATUS_LABEL[squad.status]}
          </p>
        </div>
      </div>
      {squad.status === "rejected" && squad.rejectionReason && (
        <p className="plp-m-body-secondary">Alasan: {squad.rejectionReason}</p>
      )}
      {squad.status === "held" && (
        <p className="plp-m-body-secondary">
          Alasan: {squad.holdReason ?? "Menunggu keputusan Admin"}
        </p>
      )}
      {squad.disputedCount > 0 && (
        <p className="plp-m-body-secondary">
          {squad.disputedCount} pemain melaporkan tidak seharusnya ada di roster. Kapten perlu
          memperbaiki roster.
        </p>
      )}
      <p className="plp-m-field-label">Kapten</p>
      <p className="plp-m-body-secondary">{squad.captain?.ingameNickname ?? "-"}</p>
      <RosterList
        title="Pemain Utama"
        members={squad.players}
        role="player"
        squad={squad}
        onResend={(profileId) =>
          run(
            () => resend({ squadId: squad._id as never, profileId: profileId as never }),
            "Undangan dikirim ulang.",
          )
        }
      />
      {squad.substitutes.length > 0 && (
        <RosterList
          title="Pemain Cadangan"
          members={squad.substitutes}
          role="substitute"
          squad={squad}
          onResend={(profileId) =>
            run(
              () => resend({ squadId: squad._id as never, profileId: profileId as never }),
              "Undangan dikirim ulang.",
            )
          }
        />
      )}
      {squad.consentModel === "invitation" && (
        <p className="plp-m-slide-meta" data-testid="squad-readiness">
          {squad.readiness.accepted} dari {squad.readiness.total} konfirmasi efektif
          {squad.readiness.pending ? ` · ${squad.readiness.pending} menunggu` : ""}
          {squad.readiness.rejected ? ` · ${squad.readiness.rejected} menolak` : ""}
          {squad.readiness.expired ? ` · ${squad.readiness.expired} kedaluwarsa` : ""}
        </p>
      )}
      {slotsLeft !== null && squad.status !== "approved" && (
        <p className="plp-m-slide-meta">
          Slot tersisa: {slotsLeft} dari {mine.capacity}. Status pending belum menjamin slot.
        </p>
      )}
      {mine.canEdit && squad.status !== "held" && (
        <div className="plp-m-reg-actions">
          {squad.isCaptain ? (
            <>
              {squad.status === "draft" && (
                <button
                  type="button"
                  className="plp-m-btn"
                  disabled={!squad.readiness.ready}
                  onClick={() =>
                    run(
                      () => finalize({ squadId: squad._id as never }),
                      "Squad difinalisasi. Tunggu review admin.",
                    )
                  }
                >
                  Finalisasi pendaftaran
                </button>
              )}
              <button
                type="button"
                className="plp-m-btn plp-m-btn--secondary"
                onClick={() => setEditing(true)}
              >
                {squad.readiness.rejected || squad.readiness.expired
                  ? "Ganti pemain"
                  : "Edit squad"}
              </button>
              <button
                type="button"
                className="plp-m-btn plp-m-btn--danger"
                onClick={() =>
                  run(
                    () => withdraw({ squadId: squad._id as never }),
                    "Squad ditarik dari turnamen.",
                  )
                }
              >
                Tarik pendaftaran
              </button>
            </>
          ) : (
            <button
              type="button"
              className="plp-m-btn plp-m-btn--secondary"
              onClick={() =>
                squad.consentModel === "invitation"
                  ? run(
                      () => respond({ squadId: squad._id as never, accept: false }),
                      "Lu keluar dari squad ini.",
                    )
                  : run(
                      () => dispute({ squadId: squad._id as never }),
                      "Laporan terkirim. Admin akan meninjau roster.",
                    )
              }
            >
              Saya tidak ikut squad ini
            </button>
          )}
        </div>
      )}
    </div>
  );
}

type PanelSquad = NonNullable<Extract<MySquad, { eligible: true }>["squad"]>;

function RosterList({
  title,
  members,
  role,
  squad,
  onResend,
}: {
  title: string;
  members: PanelSquad["players"];
  role: "player" | "substitute";
  squad: PanelSquad;
  onResend: (profileId: string) => void;
}) {
  return (
    <>
      <p className="plp-m-field-label">{title}</p>
      <ul className="plp-m-player-list">
        {members.map((player) => {
          const invite = [...squad.invitations]
            .reverse()
            .find((row) => row.profileId === player._id && row.role === role);
          const canResend =
            squad.isCaptain && invite && ["pending", "expired", "rejected"].includes(invite.status);
          return (
            <li key={player._id}>
              {player.ingameNickname}
              {invite && (
                <span className="plp-m-slide-meta" data-invite-status={invite.status}>
                  {" "}
                  ·{" "}
                  {invite.confirmationSource === "admin"
                    ? "Dikonfirmasi Admin atas nama pemain"
                    : INVITE_LABEL[invite.status]}
                </span>
              )}
              {canResend && (
                <button
                  type="button"
                  className="plp-m-btn plp-m-btn--secondary"
                  onClick={() => onResend(player._id)}
                >
                  Kirim ulang
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
