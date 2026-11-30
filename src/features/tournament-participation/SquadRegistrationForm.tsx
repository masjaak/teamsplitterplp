import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { CheckSquare, Square } from "@phosphor-icons/react/ssr";
import { extractErrorMessage } from "@/lib/errors";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { uploadCommunityImage } from "@/lib/community-image-upload";
import type { MemberPickerOption } from "./types";

import { optimizeLogoImage } from "@/lib/compress-image";

type RosterMember = { _id: string; ingameNickname: string; avatar?: string | null };
export type InviteStatus = "pending" | "accepted" | "rejected" | "revoked" | "expired";
export type SquadInvitationRow = {
  profileId: string;
  role: "player" | "substitute";
  status: InviteStatus;
  expiresAt: number;
  displayName: string;
  confirmationSource?: "member" | "admin" | null;
};
export type IncomingInvitation = {
  squadId: string;
  squadName: string;
  logoUrl: string | null;
  captainName: string;
  eventName: string;
  matchAt: string | null;
  role: "player" | "substitute";
  status: InviteStatus;
  expiresAt: number;
};

export type MySquad =
  | { eligible: false }
  | {
      eligible: true;
      myProfileId: string;
      rules: { activePlayers: number; maxSubstitutes: number };
      capacity: number | null;
      approvedCount: number;
      canEdit: boolean;
      invitations: IncomingInvitation[];
      squad: null | {
        _id: string;
        name: string;
        status: "draft" | "pending" | "held" | "approved" | "rejected";
        holdReason?: string;
        consentModel: "invitation" | "captain_confirmed";
        readiness: {
          accepted: number;
          pending: number;
          rejected: number;
          expired: number;
          total: number;
          ready: boolean;
        };
        invitations: SquadInvitationRow[];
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

type SquadDraft = {
  name: string;
  logo: { storageId: string; previewUrl: string } | null;
  players: string[];
  substitutes: string[];
  names: Record<string, string>;
};
const draftKey = (tournamentId: string) => `plp:squad-draft:${tournamentId}`;

// An unsent new-squad form survives remounts and reloads (a backend blip must not wipe it).
// After a reload the logo preview falls back to initials, but the uploaded logo is kept.
function readDraft(tournamentId: string): SquadDraft | null {
  try {
    const raw = sessionStorage.getItem(draftKey(tournamentId));
    return raw ? (JSON.parse(raw) as SquadDraft) : null;
  } catch {
    return null;
  }
}
function writeDraft(tournamentId: string, draft: SquadDraft | null) {
  try {
    if (draft) sessionStorage.setItem(draftKey(tournamentId), JSON.stringify(draft));
    else sessionStorage.removeItem(draftKey(tournamentId));
  } catch {
    // Storage unavailable (private mode): the in-memory form still works.
  }
}

export function SquadLogo({ url, name }: { url: string | null; name: string }) {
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

export function SquadForm({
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
  const [draft] = useState(() => (existing ? null : readDraft(tournamentId)));
  const [name, setName] = useState(existing?.name ?? draft?.name ?? "");
  const [logo, setLogo] = useState<{ storageId: string; previewUrl: string } | null>(
    existing?.logoUrl
      ? { storageId: existing.logoStorageId, previewUrl: existing.logoUrl }
      : (draft?.logo ?? null),
  );
  const [uploading, setUploading] = useState<string | null>(null);
  const [players, setPlayers] = useState<string[]>(
    existing ? existing.players.map((p) => p._id) : (draft?.players ?? [mine.myProfileId]),
  );
  const [substitutes, setSubstitutes] = useState<string[]>(
    existing ? existing.substitutes.map((p) => p._id) : (draft?.substitutes ?? []),
  );
  const [names, setNames] = useState<Record<string, string>>(() => {
    const known: Record<string, string> = { ...draft?.names, [mine.myProfileId]: "Saya (kapten)" };
    for (const p of [...(existing?.players ?? []), ...(existing?.substitutes ?? [])]) {
      known[p._id] = p.ingameNickname;
    }
    return known;
  });
  const [search, setSearch] = useState("");
  // Each search loads every profile server-side; one request per pause, not per keystroke.
  const debouncedSearch = useDebouncedValue(search);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { user } = useUser();
  const options = useQuery(
    anyApi.tournamentParticipation.listMemberPickerOptions,
    user ? { clerkUserId: user.id, roomId: roomId as never, search: debouncedSearch } : "skip",
  ) as MemberPickerOption[] | undefined;

  useEffect(() => {
    if (!existing) writeDraft(tournamentId, { name, logo, players, substitutes, names });
  }, [existing, tournamentId, name, logo, players, substitutes, names]);

  useEffect(() => {
    if (!options) return;
    setNames((current) => {
      const next = { ...current };
      for (const option of options) next[option._id] ??= option.ingameNickname;
      return next;
    });
  }, [options]);

  async function pickLogo(picked: File | undefined) {
    let file = picked;
    if (!file) return;
    setUploading("Menyesuaikan gambar...");
    try {
      file = await optimizeLogoImage(file);
      const storageId = await uploadCommunityImage(
        file,
        () => generateUploadUrl({}),
        undefined,
        (stage) =>
          setUploading(
            stage === "STORAGE_UPLOAD_STARTED" ? "Mengunggah logo..." : "Menyiapkan upload...",
          ),
      );
      setLogo({ storageId, previewUrl: URL.createObjectURL(file!) });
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
      });
      writeDraft(tournamentId, null);
      toast.success("Undangan terkirim. Tunggu pemain menerima, lalu finalisasi squad.");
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

      <p className="plp-m-field-label">Logo squad (persegi, PNG transparan disarankan)</p>
      <div className="plp-m-squad-head">
        {logo && <SquadLogo url={logo.previewUrl} name={name || "Squad"} />}
        <label className="plp-m-btn plp-m-btn--secondary">
          {logo ? "Ganti logo" : "Pilih logo"}
          <input
            type="file"
            accept="image/*"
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
      <p className="plp-m-slide-meta">
        Pilih gambar dari galeri HP. Ukuran dan format akan disesuaikan otomatis.
      </p>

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
                <div key={member._id} className="plp-m-squad-option">
                  <span>
                    <span className="plp-m-choice-title">{member.ingameNickname}</span>
                    <span className="plp-m-choice-desc">
                      {member.mainRole} · {member.currentRank}
                    </span>
                  </span>
                  <span className="plp-m-squad-option-actions">
                    <button
                      type="button"
                      className="plp-m-squad-toggle"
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
                        className="plp-m-squad-toggle"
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

      <p className="plp-m-slide-meta">
        Setiap pemain akan menerima undangan dan harus menerimanya sendiri sebelum squad bisa
        difinalisasi.
      </p>
      {problem && <p className="plp-m-slide-meta">{problem}</p>}
      <div className="plp-m-reg-actions">
        <button
          type="button"
          className="plp-m-btn"
          disabled={busy || uploading !== null || problem !== null}
          onClick={onSubmit}
        >
          {busy ? "Mengirim..." : existing ? "Simpan & kirim undangan" : "Kirim Undangan"}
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
