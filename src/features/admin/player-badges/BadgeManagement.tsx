import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Trash2, Crown } from "lucide-react";
import { BADGE_STYLE, type BadgeTier } from "@/lib/player-badges";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import {
  AdminPageHeader,
  AdminRecordTable,
  type AdminRecordColumn,
} from "@/features/admin/shared/AdminPage";

const TIERS: BadgeTier[] = ["legendary", "champion", "mvp"];

type BadgeRow = {
  _id: string;
  nicknameNorm: string;
  displayName?: string;
  label: string;
  tier: string;
  season?: number;
};

export function BadgeManagement() {
  const rows = useQuery(anyApi.player_badges.listPlayerBadges, {}) as BadgeRow[] | undefined;
  const addBadge = useAdminMutation(anyApi.player_badges.addPlayerBadge);
  const removeBadge = useAdminMutation(anyApi.player_badges.removePlayerBadge);

  const [nickname, setNickname] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [label, setLabel] = useState("");
  const [tier, setTier] = useState<BadgeTier>("legendary");
  const [season, setSeason] = useState("");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  // Client-side over the loaded list; listPlayerBadges has no search arguments.
  const visible = rows?.filter((row) => {
    const needle = query.trim().toLowerCase();
    const haystack = `${row.nicknameNorm} ${row.displayName ?? ""} ${row.label}`.toLowerCase();
    return (!needle || haystack.includes(needle)) && (!tierFilter || row.tier === tierFilter);
  });

  useEffect(() => {
    if (rows !== undefined) {
      setSlow(false);
      return;
    }
    const t = window.setTimeout(() => setSlow(true), 3000);
    return () => window.clearTimeout(t);
  }, [rows]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickname.trim() || !label.trim()) {
      toast.error("Nickname & label wajib diisi.");
      return;
    }
    setBusy(true);
    try {
      await addBadge({
        nickname: nickname.trim(),
        displayName: displayName.trim() || undefined,
        label: label.trim(),
        tier,
        season: season.trim() ? Number(season) : undefined,
      });
      toast.success(`Badge "${label.trim()}" ditambahkan ke ${nickname.trim()}.`);
      setNickname("");
      setDisplayName("");
      setLabel("");
      setSeason("");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menambah badge."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: BadgeRow) => {
    if (!confirm(`Hapus badge "${row.label}" dari ${row.displayName ?? row.nicknameNorm}?`)) return;
    try {
      await removeBadge({ id: row._id });
      toast.success("Badge dihapus.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus badge."));
    }
  };

  const columns: AdminRecordColumn<BadgeRow>[] = [
    {
      header: "Player",
      kind: "title",
      cell: (r) => `${r.displayName ? `${r.displayName} · ` : ""}${r.nicknameNorm}`,
    },
    {
      header: "Badge",
      cell: (r) => (
        <span
          className={
            "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase " +
            (BADGE_STYLE[r.tier as BadgeTier] ?? BADGE_STYLE.mvp).chip
          }
        >
          <Crown className="h-2.5 w-2.5" aria-hidden="true" />
          {r.label}
        </span>
      ),
    },
    {
      header: "Tier",
      cell: (r) =>
        `${(BADGE_STYLE[r.tier as BadgeTier] ?? BADGE_STYLE.mvp).label}${r.season ? ` · Season ${r.season}` : ""}`,
    },
    {
      header: "Aksi",
      kind: "actions",
      cell: (r) => (
        <button
          onClick={() => remove(r)}
          className="soft-button-secondary inline-flex min-h-11 items-center gap-1.5 text-xs text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Hapus
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6 font-['PLP_Member_Interface']">
      <AdminPageHeader
        title="Player Badges"
        description="Badge mengikuti nickname in-game player, jadi tampil di semua room/season tempat dia daftar."
      />

      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1.5">
          <span className="text-sm font-semibold text-[var(--ink)]">Cari</span>
          <input
            className="soft-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nickname, nama, atau label badge"
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-semibold text-[var(--ink)]">Filter</span>
          <select
            className="soft-input"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
          >
            <option value="">Semua tier</option>
            {TIERS.map((t) => (
              <option key={t} value={t}>
                {BADGE_STYLE[t].label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section className="space-y-2">
        <p className="text-xs font-semibold text-[var(--ink-secondary)]">
          Badge Terdaftar ({rows?.length ?? 0})
        </p>
        <AdminRecordTable
          label="Badge terdaftar"
          columns={columns}
          rows={visible}
          rowKey={(r) => r._id}
          template="minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr) 8rem"
          loadingText={
            slow
              ? "Data badge belum kebaca dari staging. Form tambah badge tetap bisa dicoba."
              : "Memuat…"
          }
          emptyText={
            rows?.length ? "Tidak ada badge yang cocok dengan filter." : "Belum ada badge."
          }
        />
      </section>

      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <h3 className="text-xl font-semibold sm:col-span-2">Pemberian badge</h3>
        <label className="text-sm">
          <span className="mb-1 block text-sm font-semibold text-[var(--ink)]">
            Nickname in-game *
          </span>
          <input
            className="soft-input"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="SenjataRahasia"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-sm font-semibold text-[var(--ink)]">
            Nama (opsional)
          </span>
          <input
            className="soft-input"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="William"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-sm font-semibold text-[var(--ink)]">Label badge *</span>
          <input
            className="soft-input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="MVP Season 1"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-sm font-semibold text-[var(--ink)]">Tier</span>
            <SoftSelect value={tier} onValueChange={(v) => setTier(v as BadgeTier)}>
              {TIERS.map((t) => (
                <SoftSelectItem key={t} value={t}>
                  {BADGE_STYLE[t].label}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-sm font-semibold text-[var(--ink)]">Season</span>
            <input
              className="soft-input"
              type="number"
              min={1}
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              placeholder="1"
            />
          </label>
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={busy}
            className="soft-button-primary min-h-12 w-full sm:w-auto"
          >
            {busy ? "Menambah…" : "Tambah Badge"}
          </button>
        </div>
      </form>

      <AutoAwardSection />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Phase 9 — Auto-Award Champion section
// ---------------------------------------------------------------------------

function AutoAwardSection() {
  const [roomCode, setRoomCode] = useState("");
  const [season, setSeason] = useState("");
  const [includeFinalists, setIncludeFinalists] = useState(false);
  const [busy, setBusy] = useState(false);
  const autoAward = useAdminMutation(anyApi.player_badges.autoAwardChampionBadges);

  const handleAward = async () => {
    if (!roomCode.trim()) {
      toast.error("Room code wajib diisi.");
      return;
    }
    if (
      !confirm(
        `Auto-award champion badge untuk room ${roomCode.trim()}? Bracket harus udah Finished.`,
      )
    )
      return;
    setBusy(true);
    try {
      const seasonNum = season.trim() ? Number(season.trim()) : undefined;
      const result = (await autoAward({
        roomCode: roomCode.trim(),
        season: seasonNum,
        includeFinalists,
      })) as { derived: number; inserted: number; skipped: number };
      toast.success(`Auto-award beres: ${result.inserted} badge baru, ${result.skipped} udah ada.`);
      setRoomCode("");
      setSeason("");
      setIncludeFinalists(false);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Auto-award gagal."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h3 className="text-xl font-semibold text-[var(--ink)]">Auto-award champion</h3>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Setelah bracket selesai (status Finished), tap tombol ini biar semua player di tim juara
        dapet badge champion otomatis. Tidak akan duplikat — kalau badge udah pernah di-set untuk
        kombinasi nickname/season yang sama, akan di-skip.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block text-sm font-semibold text-[var(--ink)]">Kode room *</span>
          <input
            className="soft-input"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value)}
            placeholder="pakloginpakseason2"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-sm font-semibold text-[var(--ink)]">
            Season (opsional)
          </span>
          <input
            className="soft-input"
            type="number"
            min={1}
            value={season}
            onChange={(e) => setSeason(e.target.value)}
            placeholder="2"
          />
        </label>
      </div>
      <label className="mt-3 inline-flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={includeFinalists}
          onChange={(e) => setIncludeFinalists(e.target.checked)}
          className="h-4 w-4"
        />
        <span className="text-[var(--ink-secondary)]">
          Sekalian award badge "Finalist" untuk runner-up (opsional)
        </span>
      </label>
      <button
        type="button"
        onClick={handleAward}
        disabled={busy}
        className="soft-button-primary mt-3 inline-flex min-h-12 w-full items-center gap-2 disabled:opacity-50 sm:w-auto"
      >
        <Crown className="h-4 w-4" />
        {busy ? "Lagi proses…" : "Auto-Award Sekarang"}
      </button>
    </section>
  );
}
