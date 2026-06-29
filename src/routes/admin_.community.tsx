// /admin/community — admin form for editing the Home-tab content.
// Hero banner upload, intro paragraph, sosmed links per platform,
// admin WhatsApp number, and Season champion showcase (photo + team
// + caption).
//
// All mutations gated server-side via requireAdmin; the frontend uses
// useAdminMutation so the token is attached automatically.

import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft, Upload, Trash2, Crown, Image as ImgIcon } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { useSlowLoading } from "@/lib/use-slow-loading";

export const Route = createFileRoute("/admin_/community")({
  head: () => ({ meta: [{ title: "Community Settings — Admin" }] }),
  component: AdminCommunityRoute,
});

const SOSMED_PLATFORMS = [
  { id: "discord", label: "Discord" },
  { id: "instagram", label: "Instagram" },
  { id: "threads", label: "Threads" },
  { id: "youtube", label: "YouTube" },
  { id: "tiktok", label: "TikTok" },
] as const;

type SosmedEntry = { platform: string; username: string; url: string };

function AdminCommunityRoute() {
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
        pageTitle="Community Settings"
        onUnlock={() => setUnlocked(true)}
      />
    );
  return <CommunityForm />;
}

type SettingsResponse = {
  heroImageUrl: string | null;
  introText: string | null;
  sosmedLinks: SosmedEntry[];
  adminWhatsappNumber: string | null;
  championPhotoUrl: string | null;
  championTeamName: string | null;
  championCaption: string | null;
};

function CommunityForm() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | SettingsResponse
    | null
    | undefined;
  const slowLoading = useSlowLoading(settings === undefined);

  const upsertSettings = useAdminMutation(
    anyApi.community.upsertCommunitySettings,
  );
  const generateUploadUrl = useAdminMutation(
    anyApi.community.generateCommunityImageUploadUrl,
  );
  const setHeroImage = useAdminMutation(anyApi.community.setHeroImage);
  const clearHeroImage = useAdminMutation(anyApi.community.clearHeroImage);
  const setChampionPhoto = useAdminMutation(
    anyApi.community.setChampionPhoto,
  );
  const clearChampionPhoto = useAdminMutation(
    anyApi.community.clearChampionPhoto,
  );

  // Form state — initialised from server then user-edited.
  const [introText, setIntroText] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [sosmed, setSosmed] = useState<SosmedEntry[]>(() =>
    SOSMED_PLATFORMS.map((p) => ({
      platform: p.id,
      username: "",
      url: "",
    })),
  );
  const [championTeam, setChampionTeam] = useState("");
  const [championCaption, setChampionCaption] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);

  // Hydrate form from server response once.
  useEffect(() => {
    if (!settings || hydrated) return;
    setIntroText(settings.introText ?? "");
    setWhatsapp(settings.adminWhatsappNumber ?? "");
    if (settings.sosmedLinks.length > 0) {
      // Merge: keep platform order from SOSMED_PLATFORMS, fill with
      // existing values where present.
      const byPlatform = new Map(
        settings.sosmedLinks.map((s) => [s.platform, s]),
      );
      setSosmed(
        SOSMED_PLATFORMS.map((p) => ({
          platform: p.id,
          username: byPlatform.get(p.id)?.username ?? "",
          url: byPlatform.get(p.id)?.url ?? "",
        })),
      );
    }
    setChampionTeam(settings.championTeamName ?? "");
    setChampionCaption(settings.championCaption ?? "");
    setHydrated(true);
  }, [settings, hydrated]);

  const handleSosmedChange = (
    platform: string,
    field: "username" | "url",
    value: string,
  ) => {
    setSosmed((prev) =>
      prev.map((s) =>
        s.platform === platform ? { ...s, [field]: value } : s,
      ),
    );
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      // Only persist sosmed entries with a non-empty url.
      const filteredSosmed = sosmed.filter((s) => s.url.trim() !== "");
      await upsertSettings({
        introText: introText.trim() || undefined,
        adminWhatsappNumber: whatsapp.trim() || undefined,
        sosmedLinks: filteredSosmed.length > 0 ? filteredSosmed : undefined,
        championTeamName: championTeam.trim() || undefined,
        championCaption: championCaption.trim() || undefined,
      });
      toast.success("Settings tersimpan, Pak.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan settings."));
    } finally {
      setBusy(false);
    }
  };

  const handleHeroUpload = async (file: File) => {
    setBusy(true);
    try {
      const uploadUrl = (await generateUploadUrl({})) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error("Upload gagal");
      const { storageId } = (await res.json()) as { storageId: string };
      await setHeroImage({ storageId: storageId as never });
      toast.success("Hero banner ke-update.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Upload hero banner gagal."));
    } finally {
      setBusy(false);
    }
  };

  const handleChampionUpload = async (file: File) => {
    setBusy(true);
    try {
      const uploadUrl = (await generateUploadUrl({})) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error("Upload gagal");
      const { storageId } = (await res.json()) as { storageId: string };
      await setChampionPhoto({ storageId: storageId as never });
      toast.success("Foto champion ke-update.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Upload foto champion gagal."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-6">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali ke Admin
        </Link>

        <header>
          <p className="eyebrow">Admin Panel</p>
          <h1 className="hero-display-md mt-1">Community Settings</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Edit konten Home tab — banner, intro, sosmed, champion.
          </p>
        </header>

        {settings === undefined && slowLoading && (
          <div className="soft-card p-5 text-sm text-[var(--ink-secondary)]">
            Settings staging belum kebaca. Form tetap tampil, tapi data awal mungkin belum sinkron.
          </div>
        )}

        {/* ===== Hero banner ===== */}
        <section className="soft-card p-5 sm:p-6">
          <h2 className="text-base font-bold text-[var(--ink)]">
            Hero Banner
          </h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Foto besar paling atas Home tab. Ratio 16:9. Max 4MB. Tap +
            untuk upload baru atau ganti.
          </p>
          {settings?.heroImageUrl ? (
            <div className="relative mt-3 aspect-[16/9] w-full overflow-hidden rounded-xl border border-[var(--line)]">
              <img
                src={settings.heroImageUrl}
                alt="Hero banner"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!confirm("Hapus hero banner?")) return;
                  try {
                    await clearHeroImage({});
                    toast.success("Hero banner dihapus.");
                  } catch (e) {
                    toast.error(extractErrorMessage(e, "Gagal hapus."));
                  }
                }}
                className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-red-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" /> Hapus
              </button>
            </div>
          ) : (
            <div className="mt-3 flex aspect-[16/9] w-full items-center justify-center rounded-xl border-2 border-dashed border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink-muted)]">
              <ImgIcon className="h-8 w-8" />
            </div>
          )}
          <label className="soft-button-secondary mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-2">
            <Upload className="h-4 w-4" />
            <span>Upload Hero Banner</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleHeroUpload(f);
                e.target.value = "";
              }}
            />
          </label>
        </section>

        {/* ===== Intro text ===== */}
        <section className="soft-card p-5 sm:p-6">
          <label className="block">
            <h2 className="text-base font-bold text-[var(--ink)]">
              Intro PLP
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Paragraf "Apa itu Pak Login Pak". Jangan kepanjangan.
            </p>
            <textarea
              value={introText}
              onChange={(e) => setIntroText(e.target.value)}
              rows={5}
              maxLength={500}
              placeholder="Pak Login Pak (PLP) adalah komunitas mabar..."
              className="soft-input mt-3 w-full resize-none"
            />
            <p className="mt-1 text-right text-[10px] text-[var(--ink-muted)]">
              {introText.length}/500
            </p>
          </label>
        </section>

        {/* ===== Sosmed links ===== */}
        <section className="soft-card p-5 sm:p-6">
          <h2 className="text-base font-bold text-[var(--ink)]">
            Sosmed Links
          </h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Username + URL per platform. Kosongin URL kalau gak mau
            tampil di Home.
          </p>
          <div className="mt-4 space-y-4">
            {SOSMED_PLATFORMS.map((p) => {
              const entry = sosmed.find((s) => s.platform === p.id);
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3"
                >
                  <p className="text-xs font-bold tracking-wider text-[var(--ink)] uppercase">
                    {p.label}
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <input
                      value={entry?.username ?? ""}
                      onChange={(e) =>
                        handleSosmedChange(p.id, "username", e.target.value)
                      }
                      placeholder="username"
                      className="soft-input"
                    />
                    <input
                      value={entry?.url ?? ""}
                      onChange={(e) =>
                        handleSosmedChange(p.id, "url", e.target.value)
                      }
                      placeholder="https://..."
                      className="soft-input"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ===== Admin WhatsApp ===== */}
        <section className="soft-card p-5 sm:p-6">
          <label className="block">
            <h2 className="text-base font-bold text-[var(--ink)]">
              Nomor Admin (WhatsApp)
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Format: +628xxxxxxxxxx. Tampil di tombol "Lapor Admin"
              di Home.
            </p>
            <input
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="+628xxxxxxxxxx"
              inputMode="tel"
              className="soft-input mt-3 w-full"
            />
          </label>
        </section>

        {/* ===== Champion showcase ===== */}
        <section className="soft-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--ink)]">
                Champion Showcase
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                Foto + nama tim juara + caption. Tampil di Home.
              </p>
            </div>
          </div>

          {settings?.championPhotoUrl ? (
            <div className="relative mt-4 aspect-[16/9] w-full overflow-hidden rounded-xl border border-[var(--line)]">
              <img
                src={settings.championPhotoUrl}
                alt="Champion"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!confirm("Hapus foto champion?")) return;
                  try {
                    await clearChampionPhoto({});
                    toast.success("Foto champion dihapus.");
                  } catch (e) {
                    toast.error(extractErrorMessage(e, "Gagal hapus."));
                  }
                }}
                className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-red-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" /> Hapus
              </button>
            </div>
          ) : (
            <div className="mt-4 flex aspect-[16/9] w-full items-center justify-center rounded-xl border-2 border-dashed border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink-muted)]">
              <Crown className="h-8 w-8" />
            </div>
          )}

          <label className="soft-button-secondary mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-2">
            <Upload className="h-4 w-4" />
            <span>Upload Foto Champion</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleChampionUpload(f);
                e.target.value = "";
              }}
            />
          </label>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">
                Nama Tim Juara
              </p>
              <input
                value={championTeam}
                onChange={(e) => setChampionTeam(e.target.value)}
                placeholder="Push Rank RT"
                maxLength={40}
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">
                Caption
              </p>
              <input
                value={championCaption}
                onChange={(e) => setChampionCaption(e.target.value)}
                placeholder="Juara Season 1"
                maxLength={80}
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>
        </section>

        {/* ===== Save bar ===== */}
        <div className="sticky bottom-20 sm:bottom-4">
          <button
            type="button"
            onClick={handleSave}
            disabled={busy}
            className="soft-button-primary w-full disabled:opacity-50"
          >
            {busy ? "Nyimpen…" : "Simpan Settings"}
          </button>
        </div>
      </div>
    </main>
  );
}
