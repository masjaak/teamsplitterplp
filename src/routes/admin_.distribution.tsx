import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft, Upload, Loader2, CheckCircle2, Trash2, Archive, RotateCcw } from "lucide-react";
// parseExcelFile is dynamically imported in handleFile() to keep
// xlsx out of the initial route chunk (~300KB savings).
import { aggregateByCity, type CityData } from "@/services/locationAggregator";
import { aggregateByProvince, type ProvinceData } from "@/services/provinceAggregator";
import { resolveProvince } from "@/services/provinceResolver";
import { geocodeCity } from "@/services/geocodingService";
import { computeQuality, type QualityReport } from "@/services/dataQuality";
import { getAdminLabel } from "@/lib/admin-session";
import {
  loginAdmin,
  getAdminToken,
  describeAdminAuthError,
} from "@/lib/admin-auth";
import {
  publishSnapshot,
  archiveSnapshot,
  activateSnapshot,
  deleteSnapshot,
  rowToSnapshot,
  type SnapshotRow,
} from "@/lib/distribution-snapshots";

const KNOWN = (p: string) => !!p && p.toLowerCase() !== "unknown";

export const Route = createFileRoute("/admin_/distribution")({
  head: () => ({ meta: [{ title: "Community Analytics — Admin" }] }),
  component: AdminDistributionRoute,
});

function AdminDistributionRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />;
  return <CommunityAnalytics />;
}

function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  return (
    <main className="page-shell calm flex items-center justify-center">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!pin.trim()) {
            setError("PIN belum diisi.");
            return;
          }
          setSubmitting(true);
          setError("");
          try {
            await loginAdmin(pin, getAdminLabel());
            onUnlock();
          } catch (err) {
            setError(describeAdminAuthError(err));
          } finally {
            setSubmitting(false);
          }
        }}
        className="soft-card mx-auto w-full max-w-[420px] p-7"
      >
        <h1 className="hero-display-md">Community Analytics</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">Masukkan PIN admin.</p>
        <input
          type="password"
          value={pin}
          onChange={(e) => {
            setPin(e.target.value);
            setError("");
          }}
          className="soft-input mt-5"
          placeholder="PIN"
          autoFocus
          disabled={submitting}
        />
        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
        <button
          type="submit"
          className="soft-button-primary mt-5"
          disabled={submitting}
        >
          {submitting ? "Memverifikasi…" : "Masuk"}
        </button>
      </form>
    </main>
  );
}

interface Preview {
  name: string;
  members: { name: string; city: string; province: string }[];
  cities: CityData[];
  provinces: ProvinceData[];
  quality: QualityReport;
}

function defaultName() {
  const d = new Date();
  return `Community Census ${d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Asia/Jakarta" })}`;
}

function CommunityAnalytics() {
  const rows = useQuery(anyApi.distributionSnapshots.listAll, {}) as SnapshotRow[] | null | undefined;
  const snapshots = useMemo(() => (rows ? rows.map(rowToSnapshot) : []), [rows]);

  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [name, setName] = useState("");

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLoading(true);
    try {
      // Lazy-load the xlsx parser only when an admin actually uploads a
      // file. Saves ~300KB on the first paint of /admin/distribution
      // (most visits view existing snapshots without uploading).
      const { parseExcelFile } = await import("@/services/excelParser");
      const raw = await parseExcelFile(file);
      const members = raw.map((m) => ({ ...m, province: resolveProvince(m.city, m.province) }));
      const cities = aggregateByCity(members);
      // Geocode cities missing static coords so the snapshot ships with coordinates.
      setGeocoding(true);
      for (const c of cities) {
        // Geocode cities that have no exact coords yet: truly unresolved
        // ones, and province-centroid (approx) placements we can refine.
        if (!c.resolved || c.approx) {
          const coord = await geocodeCity(c.city, c.province);
          if (coord) {
            c.lat = coord[0];
            c.lng = coord[1];
            c.resolved = true;
            c.approx = false;
          }
          // On failure the province-centroid fallback (if any) stays,
          // so the marker is still on-land in the right province.
        }
      }
      setGeocoding(false);
      const provinces = aggregateByProvince(members);
      setPreview({ name: defaultName(), members, cities, provinces, quality: computeQuality(members, cities) });
      setName(defaultName());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to read the Excel file.");
    } finally {
      setLoading(false);
      setGeocoding(false);
    }
  };

  const confirmPublish = async () => {
    if (!preview) return;
    setPublishing(true);
    try {
      const known = preview.provinces.filter((p) => KNOWN(p.province));
      await publishSnapshot({
        name: name.trim() || defaultName(),
        uploadedBy: getAdminLabel(),
        totalMembers: preview.quality.total,
        totalCities: preview.cities.length,
        totalProvinces: known.length,
        coverage: preview.quality.coverage,
        data: { cities: preview.cities, provinces: preview.provinces },
        members: preview.members,
      });
      toast.success("Dataset published. It is now the active public snapshot.");
      setPreview(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to publish.");
    } finally {
      setPublishing(false);
    }
  };

  const onArchive = async (id: string) => {
    try {
      await archiveSnapshot(id);
      toast.success("Dataset archived.");
    } catch {
      toast.error("Failed to archive.");
    }
  };
  const onRestore = async (id: string) => {
    try {
      await activateSnapshot(id);
      toast.success("Dataset restored as active.");
    } catch {
      toast.error("Failed to restore.");
    }
  };
  const onDelete = async (id: string) => {
    if (!confirm("Delete this dataset permanently?")) return;
    try {
      await deleteSnapshot(id);
      toast.success("Dataset deleted.");
    } catch {
      toast.error("Failed to delete.");
    }
  };

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-5xl">
        <header className="mb-6">
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-secondary)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Admin
          </Link>
          <p className="eyebrow mt-4">Admin · Community Analytics</p>
          <h1 className="hero-display-md mt-2">Community Analytics</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Upload, preview, and publish the dataset that powers the public distribution map.
          </p>
        </header>

        {/* Upload */}
        <div className="soft-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Dataset
              </p>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Upload an Excel file (Name + City/Province). Province is auto-resolved.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {geocoding && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Resolving locations...
                </span>
              )}
              <label className="soft-button-secondary cursor-pointer gap-2">
                <Upload className="h-4 w-4" />
                {loading ? "Processing..." : snapshots.length ? "Replace Dataset" : "Upload Dataset"}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={handleFile}
                  disabled={loading}
                />
              </label>
            </div>
          </div>
        </div>

        {preview && (
          <PreviewPanel
            preview={preview}
            name={name}
            setName={setName}
            publishing={publishing}
            onPublish={confirmPublish}
            onCancel={() => setPreview(null)}
          />
        )}

        {/* Dataset history */}
        <section className="mt-8">
          <h2 className="text-lg font-semibold text-[var(--ink)]">Datasets</h2>
          <div className="soft-card-flat mt-4 divide-y divide-[var(--line)]">
            {snapshots.length === 0 && (
              <p className="p-6 text-sm text-[var(--ink-muted)]">No datasets yet. Upload one above.</p>
            )}
            {snapshots.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--ink)]">{s.name}</span>
                    <span
                      className={
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase " +
                        (s.status === "active"
                          ? "bg-emerald-500/15 text-emerald-700"
                          : "bg-black/[0.05] text-[var(--ink-muted)]")
                      }
                    >
                      {s.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    {s.totalMembers} members · {s.totalCities} cities · {s.totalProvinces} provinces ·{" "}
                    {new Date(s.uploadedAt).toLocaleDateString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      timeZone: "Asia/Jakarta",
                    })}{" "}
                    · {s.uploadedBy}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {s.status === "archived" ? (
                    <button onClick={() => onRestore(s.id)} className="soft-button-secondary gap-1.5">
                      <RotateCcw className="h-3.5 w-3.5" /> Restore
                    </button>
                  ) : (
                    <button onClick={() => onArchive(s.id)} className="soft-button-secondary gap-1.5">
                      <Archive className="h-3.5 w-3.5" /> Archive
                    </button>
                  )}
                  <button
                    onClick={() => onDelete(s.id)}
                    className="soft-button-secondary gap-1.5 text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

function PreviewPanel({
  preview,
  name,
  setName,
  publishing,
  onPublish,
  onCancel,
}: {
  preview: Preview;
  name: string;
  setName: (v: string) => void;
  publishing: boolean;
  onPublish: () => void;
  onCancel: () => void;
}) {
  const { cities, provinces, quality } = preview;
  const known = provinces.filter((p) => KNOWN(p.province));
  const missing = cities.filter((c) => !KNOWN(c.province) || !c.resolved);
  const q = quality;

  const stat = (label: string, value: string | number) => (
    <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-center">
      <p className="text-2xl font-semibold text-[var(--ink)]">{value}</p>
      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{label}</p>
    </div>
  );

  return (
    <div className="soft-card mt-6">
      <div className="flex items-center gap-2 text-[var(--ink-muted)]">
        <CheckCircle2 className="h-4 w-4" />
        <span className="text-xs font-semibold tracking-wider uppercase">Preview before publish</span>
      </div>

      <label className="mt-4 block text-xs font-medium text-[var(--ink-muted)]">Dataset name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} className="soft-input mt-1" />

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stat("Members", q.total)}
        {stat("Cities", cities.length)}
        {stat("Provinces", known.length)}
        {stat("Coverage", `${q.coverage.toFixed(1)}%`)}
      </div>

      {/* Data quality */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-[12px] border border-[var(--line)] p-4">
          <p className="mb-2 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Data Quality
          </p>
          {[
            ["Resolved provinces", q.resolvedProvinces],
            ["Unknown provinces", q.unknownProvinces],
            ["Duplicate members", q.duplicateMembers],
            ["Duplicate cities", q.duplicateCities],
            ["Invalid records", q.invalidRecords],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between py-0.5 text-sm">
              <span className="text-[var(--ink-secondary)]">{label}</span>
              <span className="font-semibold text-[var(--ink)]">{value}</span>
            </div>
          ))}
        </div>

        <div className="rounded-[12px] border border-[var(--line)] p-4">
          <p className="mb-2 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Top Regions
          </p>
          {known.slice(0, 5).map((p, i) => (
            <div key={p.province} className="flex items-center justify-between py-0.5 text-sm">
              <span className="text-[var(--ink)]">
                #{i + 1} {p.province}
              </span>
              <span className="text-[var(--ink-muted)]">{p.count}</span>
            </div>
          ))}
        </div>
      </div>

      {missing.length > 0 && (
        <div className="mt-4 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-4">
          <p className="mb-1 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Missing locations ({missing.length})
          </p>
          <p className="text-sm text-[var(--ink-secondary)]">
            {missing.slice(0, 12).map((c) => c.city).join(", ")}
            {missing.length > 12 ? "…" : ""}
          </p>
        </div>
      )}

      <div className="mt-6 flex items-center justify-end gap-3">
        <button onClick={onCancel} className="soft-button-secondary" disabled={publishing}>
          Cancel
        </button>
        <button onClick={onPublish} className="soft-button-primary !w-auto px-6" disabled={publishing}>
          {publishing ? "Publishing..." : "Confirm & Publish"}
        </button>
      </div>
    </div>
  );
}
