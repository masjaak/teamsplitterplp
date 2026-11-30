import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Archive, Database, Loader2, Send } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ADMIN_TAB,
  ADMIN_TAB_LIST,
  AdminNote,
  AdminPageHeader,
  AdminRecordTable,
} from "../shared/AdminPage";
import { useSlowLoading } from "@/lib/use-slow-loading";
import {
  generateSnapshot,
  publishGeneratedSnapshot,
  archiveSnapshot,
  rowToSnapshot,
  type SnapshotRow,
} from "@/lib/distribution-snapshots";

function defaultName() {
  const d = new Date();
  return `Community Census ${d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Asia/Jakarta" })}`;
}

interface LiveCensus {
  sourceVersion: string;
  generatedAt: number;
  latestSourceUpdatedAt: number;
  sourceFingerprint: string;
  signedUserCount: number;
  profileCount: number;
  verifiedMemberCount: number;
  mappableMemberCount: number;
  missingLocationCount: number;
  rawOnlyLocationCount: number;
  unresolvedLocationCount: number;
  profileLocationCount: number;
  importedFallbackCount: number;
  conflictCount: number;
  signedUsersWithoutProfile: number;
  profilesWithoutSignedUserLink: number;
  excludedPendingCount: number;
  excludedNeedsReviewCount: number;
  excludedRejectedCount: number;
  excludedBannedCount: number;
  excludedBlockedCount: number;
  excludedUnclassifiedCount: number;
  totalCities: number;
  totalProvinces: number;
  locationDiagnostics: Array<{
    status: string;
    reason?: string;
    province: string | null;
    city: string | null;
    count: number;
  }>;
  provinces: Array<{
    province: string | null;
    count: number;
    cities: Array<{ city: string | null; count: number }>;
  }>;
}

const FRESHNESS_LABEL: Record<string, string> = {
  fresh: "Fresh",
  outdated: "Outdated",
  unknown: "Legacy",
};

function deltaLabel(value: number | null | undefined): string {
  if (value == null) return "—";
  if (value === 0) return "±0";
  return value > 0 ? `+${value}` : `${value}`;
}

function Kpi({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="flex flex-col rounded-lg bg-[var(--bg-elevated)] p-4">
      <span className="text-xs font-semibold tracking-wide text-[var(--ink-muted)] uppercase">
        {label}
      </span>
      <span className="mt-1 text-2xl font-semibold tabular-nums text-[var(--ink)]">{value}</span>
      {hint && <span className="mt-1 text-xs text-[var(--ink-muted)]">{hint}</span>}
    </div>
  );
}

export function CommunityAnalytics() {
  const adminToken = getAdminToken();
  const rows = useQuery(
    anyApi.distributionSnapshots.listAdmin,
    adminToken ? { adminToken } : "skip",
  ) as SnapshotRow[] | null | undefined;
  const live = useQuery(
    anyApi.distributionSnapshots.getLiveCensus,
    adminToken ? { adminToken } : "skip",
  ) as LiveCensus | null | undefined;
  const snapshots = useMemo(() => (rows ? rows.map(rowToSnapshot) : []), [rows]);
  const slowLoading = useSlowLoading(rows === undefined);

  const [generating, setGenerating] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [name, setName] = useState(defaultName);

  const onGenerate = async () => {
    setGenerating(true);
    try {
      const result = await generateSnapshot(name.trim() || defaultName());
      toast.success(
        result.created
          ? "Draft generated dari data live."
          : "Draft terbaru sudah ada — data sumber belum berubah.",
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal generate draft."));
    } finally {
      setGenerating(false);
    }
  };

  const onPublish = async (id: string) => {
    setPublishingId(id);
    try {
      await publishGeneratedSnapshot(id);
      toast.success("Snapshot dipublikasikan. Dataset aktif sebelumnya diarsipkan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal publish snapshot."));
    } finally {
      setPublishingId(null);
    }
  };

  const onArchive = async (id: string) => {
    try {
      await archiveSnapshot(id);
      toast.success("Dataset diarsipkan.");
    } catch {
      toast.error("Gagal archive dataset.");
    }
  };

  const totalExcluded =
    (live?.excludedPendingCount ?? 0) +
    (live?.excludedNeedsReviewCount ?? 0) +
    (live?.excludedRejectedCount ?? 0) +
    (live?.excludedBannedCount ?? 0) +
    (live?.excludedBlockedCount ?? 0) +
    (live?.excludedUnclassifiedCount ?? 0);

  return (
    <Tabs defaultValue="census" className="mx-auto max-w-5xl space-y-6">
      <AdminPageHeader
        title="Analytics"
        description="Populasi komunitas = profil terverifikasi. Lokasi mappable = profil dengan lokasi sahih. Draft di-generate dari data live dan publish tetap tindakan eksplisit."
      />
      <TabsList className={ADMIN_TAB_LIST} aria-label="Bagian Analytics">
        <TabsTrigger value="census" className={ADMIN_TAB}>
          Census langsung
        </TabsTrigger>
        <TabsTrigger value="datasets" className={ADMIN_TAB}>
          Datasets
        </TabsTrigger>
      </TabsList>

      {rows === undefined && slowLoading && (
        <div className="soft-card mb-6 p-5 text-sm text-[var(--ink-secondary)]">
          Dataset staging belum kebaca. Generate tetap bisa dicoba kalau koneksi sudah balik.
        </div>
      )}

      <TabsContent value="census">
        <section className="soft-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[var(--ink-muted)]">
              <Database className="h-4 w-4" />
              <p className="text-xs font-semibold tracking-wider uppercase">Census live</p>
            </div>
            <p className="text-xs text-[var(--ink-muted)]">
              {live
                ? new Date(live.generatedAt).toLocaleString("en-GB", { timeZone: "Asia/Jakarta" })
                : "…"}
            </p>
          </div>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Dihitung langsung dari tabel live — bukan dari upload. Lokasi dipakai dari profil, lalu
            fallback deterministik ke data member, tanpa join nama.
          </p>
          {live ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Kpi label="Signed users" value={live.signedUserCount} hint="akun terdaftar" />
                <Kpi label="Profiles" value={live.profileCount} hint="profil lengkap" />
                <Kpi
                  label="Verified members"
                  value={live.verifiedMemberCount}
                  hint="populasi komunitas"
                />
                <Kpi
                  label="Mappable members"
                  value={live.mappableMemberCount}
                  hint="dengan lokasi sahih"
                />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Kpi
                  label="Missing location"
                  value={live.missingLocationCount}
                  hint="verified, belum ada lokasi"
                />
                <Kpi
                  label="Partial location"
                  value={live.rawOnlyLocationCount}
                  hint="domisili belum lengkap"
                />
                <Kpi
                  label="Unresolved geo"
                  value={live.unresolvedLocationCount}
                  hint="tidak aman dipetakan"
                />
                <Kpi label="Cities" value={live.totalCities} />
                <Kpi label="Provinces" value={live.totalProvinces} />
              </div>
              <p className="mt-3 text-[10px] text-[var(--ink-muted)]">
                Projection {live.sourceVersion} · {live.sourceFingerprint}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Kpi label="From profile" value={live.profileLocationCount} hint="lokasi profil" />
                <Kpi
                  label="Imported fallback"
                  value={live.importedFallbackCount}
                  hint="fallback member map"
                />
                <Kpi label="Conflicts" value={live.conflictCount} hint="profil vs member" />
                <Kpi label="Excluded" value={totalExcluded} hint="pending / rejected / banned" />
              </div>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <input
                  aria-label="Nama snapshot"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="soft-input"
                />
                <button
                  type="button"
                  onClick={onGenerate}
                  disabled={generating}
                  className="soft-button-primary shrink-0 gap-2 sm:!w-auto"
                >
                  {generating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Database className="h-4 w-4" />
                  )}
                  {generating ? "Generating..." : "Generate draft"}
                </button>
              </div>
              {name.trim() && (
                <p className="mt-2 text-xs text-[var(--ink-muted)]">
                  Draft dengan judul yang sama dan fingerprint sumber identik tidak diduplikasi.
                </p>
              )}
            </>
          ) : (
            <p className="mt-3 text-sm text-[var(--ink-muted)]">Memuat census…</p>
          )}
        </section>
      </TabsContent>

      <TabsContent value="datasets" className="space-y-6">
        <AdminRecordTable
          label="Dataset census"
          template="minmax(0,2.4fr) minmax(0,.6fr) minmax(0,1fr)"
          loadingText="Memuat dataset…"
          emptyText="Belum ada dataset. Generate draft census di tab Census langsung."
          rows={rows === undefined ? undefined : snapshots}
          rowKey={(s) => s.id}
          columns={[
            {
              header: "Dataset",
              kind: "title",
              cell: (s) => {
                const row = rows?.find((r) => r._id === s.id);
                const isCanonical = !!s.sourceVersion;
                const verified = s.verifiedMemberCount ?? s.totalMembers;
                return (
                  <>
                    <span>{s.name}</span>
                    {!isCanonical && <span className="ml-2 text-xs uppercase">Legacy</span>}
                    <div className="font-normal">
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        {isCanonical
                          ? `${verified} verified · ${s.mappableMemberCount ?? s.totalMembers} mappable · `
                          : `${s.totalMembers} members (legacy source) · `}
                        {s.totalCities} cities · {s.totalProvinces} provinces ·{" "}
                        {isCanonical ? `${s.missingLocationCount ?? 0} missing · ` : ""}
                        {new Date(s.generatedAt ?? s.uploadedAt).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          timeZone: "Asia/Jakarta",
                        })}{" "}
                        · {s.generatedBy ?? s.uploadedBy}
                      </p>
                      {row?.liveVerifiedMembers !== undefined && (
                        <p className="mt-1 text-xs text-[var(--ink-muted)]">
                          Live {row.liveVerifiedMembers} verified · {row.liveMappableMembers ?? 0}{" "}
                          mappable
                          {" · "}
                          {FRESHNESS_LABEL[row.freshnessStatus ?? "unknown"] ??
                            row.freshnessStatus}{" "}
                          · delta verified {deltaLabel(row.deltaVerifiedMembers)} · mappable{" "}
                          {deltaLabel(row.deltaMappableMembers)} · cities{" "}
                          {deltaLabel(row.deltaCities)}
                        </p>
                      )}
                    </div>
                  </>
                );
              },
            },
            { header: "Status", cell: (s) => s.status },
            {
              header: "Publikasi",
              kind: "actions",
              cell: (s) => {
                const isCanonical = !!s.sourceVersion;
                return (
                  <>
                    {s.status === "draft" && isCanonical ? (
                      <button
                        onClick={() => onPublish(s.id)}
                        disabled={publishingId === s.id}
                        className="soft-button-primary gap-1.5 !w-auto"
                      >
                        {publishingId === s.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Publish
                      </button>
                    ) : s.status === "draft" ? (
                      <span className="text-xs text-[var(--ink-muted)]">
                        Legacy draft — tidak bisa dipublish via flow baru.
                      </span>
                    ) : s.status === "active" ? (
                      <button
                        onClick={() => onArchive(s.id)}
                        className="soft-button-secondary gap-1.5"
                      >
                        <Archive className="h-3.5 w-3.5" /> Archive
                      </button>
                    ) : null}
                  </>
                );
              },
            },
          ]}
        />
        <AdminNote title="Draft berubah sumber">
          Publish ditolak bila fingerprint sudah berbeda dari census sekarang. Generate ulang
          sebelum publish.
        </AdminNote>
      </TabsContent>
    </Tabs>
  );
}
