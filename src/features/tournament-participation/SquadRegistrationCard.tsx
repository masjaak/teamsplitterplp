import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useClerk, useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import { SquadForm, SquadLogo, type MySquad } from "./SquadRegistrationForm";

const STATUS_LABEL = {
  pending: "Menunggu review admin",
  approved: "Disetujui — squad masuk turnamen",
  rejected: "Ditolak",
} as const;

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
  return <SquadPanel roomId={roomId} tournamentId={tournamentId} mine={mine} />;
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
  const slotsLeft = mine.capacity === null ? null : Math.max(0, mine.capacity - mine.approvedCount);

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

  async function run(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      toast.success(success);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Aksi gagal."));
    }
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
      {squad.disputedCount > 0 && (
        <p className="plp-m-body-secondary">
          {squad.disputedCount} pemain melaporkan tidak seharusnya ada di roster. Kapten perlu
          memperbaiki roster.
        </p>
      )}
      <p className="plp-m-field-label">Kapten</p>
      <p className="plp-m-body-secondary">{squad.captain?.ingameNickname ?? "-"}</p>
      <p className="plp-m-field-label">Pemain utama</p>
      <ul className="plp-m-player-list">
        {squad.players.map((player) => (
          <li key={player._id}>{player.ingameNickname}</li>
        ))}
      </ul>
      {squad.substitutes.length > 0 && (
        <>
          <p className="plp-m-field-label">Cadangan</p>
          <ul className="plp-m-player-list">
            {squad.substitutes.map((player) => (
              <li key={player._id}>{player.ingameNickname}</li>
            ))}
          </ul>
        </>
      )}
      {slotsLeft !== null && squad.status !== "approved" && (
        <p className="plp-m-slide-meta">
          Slot tersisa: {slotsLeft} dari {mine.capacity}. Status pending belum menjamin slot.
        </p>
      )}
      {mine.canEdit && (
        <div className="plp-m-reg-actions">
          {squad.isCaptain ? (
            <>
              <button type="button" className="plp-m-btn" onClick={() => setEditing(true)}>
                Edit squad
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
                run(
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
