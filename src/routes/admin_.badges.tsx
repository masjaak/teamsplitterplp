import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery, useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft, Trash2, Crown } from "lucide-react";
import { BADGE_STYLE, type BadgeTier } from "@/lib/player-badges";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import {
  getAdminToken,
} from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";

const TIERS: BadgeTier[] = ["legendary", "champion", "mvp"];

export const Route = createFileRoute("/admin_/badges")({
  head: () => ({ meta: [{ title: "Player Badges — Admin" }] }),
  component: AdminBadgesRoute,
});

function AdminBadgesRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked)
    return (
      <AdminLoginGate
        pageTitle="Player Badges"
        onUnlock={() => setUnlocked(true)}
      />
    );
  return <BadgeManagement />;
}

type BadgeRow = {
  _id: string;
  nicknameNorm: string;
  displayName?: string;
  label: string;
  tier: string;
  season?: number;
};

function BadgeManagement() {
  const rows = useQuery(anyApi.player_badges.listPlayerBadges, {}) as
    | BadgeRow[]
    | undefined;
  const addBadge = useAdminMutation(anyApi.player_badges.addPlayerBadge);
  const removeBadge = useAdminMutation(anyApi.player_badges.removePlayerBadge);

  const [nickname, setNickname] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [label, setLabel] = useState("");
  const [tier, setTier] = useState<BadgeTier>("legendary");
  const [season, setSeason] = useState("");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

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

  return (
    <div className="page-shell">
      <div className="page-frame space-y-6 py-8">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali ke Admin
        </Link>

        <header>
          <p className="eyebrow">Player Badges</p>
          <h1 className="hero-display-md">Hall of Fame</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
            Badge mengikuti <strong>nickname in-game</strong> player, jadi tampil
            di semua room/season tempat dia daftar. Cocok buat MVP final, juara,
            dll.
          </p>
        </header>

        <AutoAwardSection />

        <form onSubmit={submit} className="soft-card grid gap-3 p-4 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Nickname in-game *
            </span>
            <input className="soft-input" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="SenjataRahasia" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Nama (opsional)
            </span>
            <input className="soft-input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="William" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Label badge *
            </span>
            <input className="soft-input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="MVP Season 1" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Tier
              </span>
              <SoftSelect value={tier} onValueChange={(v) => setTier(v as BadgeTier)}>
                {TIERS.map((t) => (
                  <SoftSelectItem key={t} value={t}>
                    {BADGE_STYLE[t].label}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Season
              </span>
              <input className="soft-input" type="number" min={1} value={season} onChange={(e) => setSeason(e.target.value)} placeholder="1" />
            </label>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className="soft-button-primary">
              {busy ? "Menambah…" : "Tambah Badge"}
            </button>
          </div>
        </form>

        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="border-b border-[var(--line)] bg-[var(--surface-frame)] px-4 py-2.5 text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Badge Terdaftar ({rows?.length ?? 0})
          </div>
          {rows === undefined ? (
            <div className="p-4 text-sm text-[var(--ink-muted)]">
              {slow
                ? "Data badge belum kebaca dari staging. Form tambah badge tetap bisa dicoba."
                : "Memuat…"}
            </div>
          ) : rows.length === 0 ? (
            <div className="p-4 text-sm text-[var(--ink-muted)]">Belum ada badge.</div>
          ) : (
            rows.map((r) => {
              const style = BADGE_STYLE[r.tier as BadgeTier] ?? BADGE_STYLE.mvp;
              return (
              <div
                key={r._id}
                className="flex items-center gap-3 border-b border-[var(--line)] px-4 py-3 last:border-0"
              >
                <span
                  className={
                    "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase " +
                    style.chip
                  }
                >
                  <Crown className="h-2.5 w-2.5" />
                  {r.label}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--ink)]">
                    {r.displayName ? `${r.displayName} · ` : ""}
                    {r.nicknameNorm}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {style.label}
                    {r.season ? ` · Season ${r.season}` : ""}
                  </p>
                </div>
                <button
                  onClick={() => remove(r)}
                  className="soft-button-secondary inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Hapus
                </button>
              </div>
              );
            })
          )}
        </div>
      </div>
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
  const autoAward = useAdminMutation(
    anyApi.player_badges.autoAwardChampionBadges,
  );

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
      toast.success(
        `Auto-award beres: ${result.inserted} badge baru, ${result.skipped} udah ada.`,
      );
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
    <section className="soft-card border-amber-500/30 bg-amber-50/40 p-4">
      <div className="flex items-center gap-2">
        <Crown className="h-5 w-5 text-amber-700" aria-hidden />
        <h2 className="text-base font-bold text-[var(--ink)]">
          Auto-Award Champion (Phase 9)
        </h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
        Setelah bracket selesai (status Finished), tap tombol ini biar
        semua player di tim juara dapet badge champion otomatis. Tidak
        akan duplikat — kalau badge udah pernah di-set untuk kombinasi
        nickname/season yang sama, akan di-skip.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Room Code *
          </span>
          <input
            className="soft-input"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value)}
            placeholder="pakloginpakseason2"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Season Number (opsional)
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
        className="soft-button-primary mt-3 inline-flex items-center gap-2 disabled:opacity-50"
      >
        <Crown className="h-4 w-4" />
        {busy ? "Lagi proses…" : "Auto-Award Sekarang"}
      </button>
    </section>
  );
}
