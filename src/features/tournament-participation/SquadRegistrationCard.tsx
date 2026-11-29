import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useClerk, useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { CheckSquare, Square } from "@phosphor-icons/react/ssr";
import { extractErrorMessage } from "@/lib/errors";
import { uploadCommunityImage } from "@/lib/community-image-upload";
import type { MemberPickerOption } from "./types";

const LOGO_MAX_BYTES = 1024 * 1024;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

type RosterMember = { _id: string; ingameNickname: string; avatar?: string | null };
type MySquad =
  | { eligible: false }
  | {
      eligible: true;
      myProfileId: string;
      rules: { activePlayers: number; maxSubstitutes: number };
      capacity: number | null;
      approvedCount: number;
      canEdit: boolean;
      squad: null | {
        _id: string;
        name: string;
        status: "pending" | "approved" | "rejected";
        rejectionReason?: string;
        logoUrl: string | null;
        logoStorageId: string;
        captain: RosterMember | null;
        players: RosterMember[];
        substitutes: RosterMember[];
        disputedCount: number;
        isCaptain: boolean;
      };
    };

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

function SquadLogo({ url, name }: { url: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  if (!url || broken) {
    return (
      <span className="plp-m-squad-logo" aria-label={`Logo ${name}`} role="img">
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      className="plp-m-squad-logo"
      src={url}
      alt={`Logo ${name}`}
      width={56}
      height={56}
      onError={() => setBroken(true)}
    />
  );
}

function SquadForm({
  roomId,
  tournamentId,
  mine,
  onDone,
}: {
  roomId: string;
  tournamentId: string;
  mine: Extract<MySquad, { eligible: true }>;
  onDone: () => void;
}) {
  const existing = mine.squad;
  const { activePlayers, maxSubstitutes } = mine.rules;
  const generateUploadUrl = useMutation(anyApi.tournamentSquads.generateLogoUploadUrl);
  const submit = useMutation(anyApi.tournamentSquads.submit);
  const [name, setName] = useState(existing?.name ?? "");
  const [logo, setLogo] = useState<{ storageId: string; previewUrl: string } | null>(
    existing?.logoUrl ? { storageId: existing.logoStorageId, previewUrl: existing.logoUrl } : null,
  );
  const [uploading, setUploading] = useState<string | null>(null);
  const [players, setPlayers] = useState<string[]>(
    existing ? existing.players.map((p) => p._id) : [mine.myProfileId],
  );
  const [substitutes, setSubstitutes] = useState<string[]>(
    existing ? existing.substitutes.map((p) => p._id) : [],
  );
  const [names, setNames] = useState<Record<string, string>>(() => {
    const known: Record<string, string> = { [mine.myProfileId]: "Saya (kapten)" };
    for (const p of [...(existing?.players ?? []), ...(existing?.substitutes ?? [])]) {
      known[p._id] = p.ingameNickname;
    }
    return known;
  });
  const [search, setSearch] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { user } = useUser();
  const options = useQuery(
    anyApi.tournamentParticipation.listMemberPickerOptions,
    user ? { clerkUserId: user.id, roomId: roomId as never, search } : "skip",
  ) as MemberPickerOption[] | undefined;

  useEffect(() => {
    if (!options) return;
    setNames((current) => {
      const next = { ...current };
      for (const option of options) next[option._id] ??= option.ingameNickname;
      return next;
    });
  }, [options]);

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) return toast.error("Logo harus PNG, JPG atau WebP.");
    if (file.size > LOGO_MAX_BYTES) return toast.error("Ukuran logo maksimal 1 MB.");
    setUploading("Menyiapkan upload...");
    try {
      const storageId = await uploadCommunityImage(
        file,
        () => generateUploadUrl({}),
        undefined,
        (stage) =>
          setUploading(
            stage === "STORAGE_UPLOAD_STARTED" ? "Mengunggah logo..." : "Menyiapkan upload...",
          ),
      );
      setLogo({ storageId, previewUrl: URL.createObjectURL(file) });
    } catch (error) {
      // The previous logo stays selected, so a failed retry never breaks the registration.
      toast.error(extractErrorMessage(error, "Upload logo gagal. Coba lagi."));
    } finally {
      setUploading(null);
    }
  }

  function toggle(id: string, list: "players" | "substitutes") {
    const [current, set, limit] =
      list === "players"
        ? [players, setPlayers, activePlayers]
        : [substitutes, setSubstitutes, maxSubstitutes];
    if (current.includes(id)) return set(current.filter((value) => value !== id));
    const other = list === "players" ? substitutes : players;
    if (other.includes(id)) return toast.error("Pemain ini sudah dipilih di daftar lain.");
    if (current.length >= limit) return toast.error(`Maksimal ${limit} pemain.`);
    set([...current, id]);
  }

  const problem =
    name.trim().length < 2
      ? "Isi nama squad."
      : !logo
        ? "Upload logo squad."
        : players.length !== activePlayers
          ? `Pilih tepat ${activePlayers} pemain utama (${players.length}/${activePlayers}).`
          : !consent
            ? "Centang konfirmasi persetujuan pemain."
            : null;

  async function onSubmit() {
    if (busyRef.current || problem || !logo) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await submit({
        tournamentId: tournamentId as never,
        squadId: existing?._id as never,
        name,
        logoStorageId: logo.storageId as never,
        playerProfileIds: players as never,
        substituteProfileIds: substitutes as never,
        consentConfirmed: consent,
      });
      toast.success("Squad terkirim. Tunggu review admin.");
      onDone();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Pendaftaran squad gagal."));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const label = (id: string) => names[id] ?? "Member";

  return (
    <div className="plp-m-reg-panel">
      <h2 className="plp-m-section-title">{existing ? "Edit Squad" : "Daftar Squad"}</h2>
      {existing?.status === "approved" && (
        <p className="plp-m-body-secondary">
          Squad sudah disetujui. Perubahan akan dikirim ulang ke admin untuk review.
        </p>
      )}
      <label className="plp-m-field-label" htmlFor="squad-name">
        Nama squad
      </label>
      <input
        id="squad-name"
        className="soft-input"
        value={name}
        maxLength={32}
        onChange={(event) => setName(event.target.value)}
        placeholder="Contoh: Kopi Susu Esports"
      />

      <p className="plp-m-field-label">
        Logo squad (persegi, PNG transparan disarankan, maks 1 MB)
      </p>
      <div className="plp-m-squad-head">
        {logo && <SquadLogo url={logo.previewUrl} name={name || "Squad"} />}
        <label className="plp-m-btn plp-m-btn--secondary">
          {logo ? "Ganti logo" : "Pilih logo"}
          <input
            type="file"
            accept={LOGO_TYPES.join(",")}
            className="sr-only"
            disabled={uploading !== null || busy}
            onChange={(event) => {
              void pickLogo(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        {uploading && (
          <span className="plp-m-slide-meta" role="status">
            {uploading}
          </span>
        )}
      </div>

      <p className="plp-m-field-label">
        Pemain utama {players.length}/{activePlayers} · Cadangan {substitutes.length}/
        {maxSubstitutes}
      </p>
      <div className="plp-m-chip-row">
        {players.map((id) => (
          <button
            key={id}
            type="button"
            className="plp-m-btn plp-m-btn--secondary"
            onClick={() => toggle(id, "players")}
          >
            {label(id)} ✕
          </button>
        ))}
        {substitutes.map((id) => (
          <button
            key={id}
            type="button"
            className="plp-m-btn plp-m-btn--secondary"
            onClick={() => toggle(id, "substitutes")}
          >
            {label(id)} (cadangan) ✕
          </button>
        ))}
      </div>
      {!players.includes(mine.myProfileId) && !substitutes.includes(mine.myProfileId) && (
        <button
          type="button"
          className="plp-m-btn plp-m-btn--secondary"
          onClick={() => toggle(mine.myProfileId, "players")}
        >
          Saya ikut main
        </button>
      )}

      <div className="plp-m-reg-picker">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cari nickname atau nama member..."
          className="soft-input"
          aria-label="Cari member"
        />
        <div className="plp-m-reg-options">
          {options === undefined ? (
            <p className="plp-m-body-secondary">Memuat member...</p>
          ) : options.length === 0 ? (
            <p className="plp-m-body-secondary">Member tidak ditemukan.</p>
          ) : (
            options.map((member) => {
              const asPlayer = players.includes(member._id);
              const asSub = substitutes.includes(member._id);
              return (
                <div key={member._id} className="plp-m-choice plp-m-reg-option">
                  <span>
                    <span className="plp-m-choice-title">{member.ingameNickname}</span>
                    <span className="plp-m-choice-desc">
                      {member.mainRole} · {member.currentRank}
                    </span>
                  </span>
                  <span className="plp-m-reg-actions">
                    <button
                      type="button"
                      aria-pressed={asPlayer}
                      aria-label={`${member.ingameNickname} sebagai pemain utama`}
                      onClick={() => toggle(member._id, "players")}
                    >
                      {asPlayer ? (
                        <CheckSquare size={20} weight="fill" aria-hidden />
                      ) : (
                        <Square size={20} aria-hidden />
                      )}
                      Utama
                    </button>
                    {maxSubstitutes > 0 && (
                      <button
                        type="button"
                        aria-pressed={asSub}
                        aria-label={`${member.ingameNickname} sebagai cadangan`}
                        onClick={() => toggle(member._id, "substitutes")}
                      >
                        {asSub ? (
                          <CheckSquare size={20} weight="fill" aria-hidden />
                        ) : (
                          <Square size={20} aria-hidden />
                        )}
                        Cadangan
                      </button>
                    )}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      <label className="plp-m-choice">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
        />
        <span className="plp-m-choice-desc">
          Saya sudah minta izin ke semua pemain di atas untuk didaftarkan di squad ini.
        </span>
      </label>
      {problem && <p className="plp-m-slide-meta">{problem}</p>}
      <div className="plp-m-reg-actions">
        <button
          type="button"
          className="plp-m-btn"
          disabled={busy || uploading !== null || problem !== null}
          onClick={onSubmit}
        >
          {busy ? "Mengirim..." : existing ? "Kirim perubahan" : "Kirim pendaftaran"}
        </button>
        {existing && (
          <button type="button" className="plp-m-btn plp-m-btn--secondary" onClick={onDone}>
            Batal
          </button>
        )}
      </div>
    </div>
  );
}
