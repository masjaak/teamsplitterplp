import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Archive, Database, Loader2, Send } from "lucide-react";
import { getAdminLabel } from "@/lib/admin-session";
import { getAdminToken } from "@/lib/admin-auth";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { useSlowLoading } from "@/lib/use-slow-loading";
import {
  generateSnapshot,
  publishGeneratedSnapshot,
  archiveSnapshot,
  rowToSnapshot,
  type SnapshotRow,
} from "@/lib/distribution-snapshots";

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
  if (!unlocked)
    return <AdminLoginGate pageTitle="Community Analytics" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/analytics">
      <CommunityAnalytics />
    </AdminShell>
  );
}

function defaultName() {
  const d = new Date();
  return `Community Census ${d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Asia/Jakarta" })}`;
}

export function CommunityAnalytics() {
  const adminToken = getAdminToken();
  const rows = useQuery(
    anyApi.distributionSnapshots.listAdmin,
    adminToken ? { adminToken } : "skip",
  ) as SnapshotRow[] | null | undefined;
  const snapshots = useMemo(() => (rows ? rows.map(rowToSnapshot) : []), [rows]);
  const slowLoading = useSlowLoading(rows === undefined);

  const [generating, setGenerating] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [name, setName] = useState(defaultName);

  const onGenerate = async () => {
    setGenerating(true);
    try {
      await generateSnapshot(name.trim() || defaultName(), getAdminLabel());
      toast.success("Draft generated from the canonical member map.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate snapshot.");
    } finally {
      setGenerating(false);
    }
  };

  const onPublish = async (id: string) => {
    setPublishingId(id);
    try {
      await publishGeneratedSnapshot(id);
      toast.success("Snapshot published. The previous active snapshot was archived.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to publish.");
    } finally {
      setPublishingId(null);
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
  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6">
        <p className="eyebrow">Admin · Community Analytics</p>
        <h1 className="hero-display-md mt-2">Community Analytics</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Generate and publish an aggregate snapshot from the canonical member map.
        </p>
      </header>

      {rows === undefined && slowLoading && (
        <div className="soft-card mb-6 p-5 text-sm text-[var(--ink-secondary)]">
          Dataset staging belum kebaca. Upload tetap bisa dicoba kalau koneksi sudah balik.
        </div>
      )}

      <div className="soft-card">
        <div className="flex items-center gap-2 text-[var(--ink-muted)]">
          <Database className="h-4 w-4" />
          <p className="text-xs font-semibold tracking-wider uppercase">Canonical snapshot</p>
        </div>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Generation reads approved Profile locations first and imported locations as fallback.
          Publishing remains a separate explicit action.
        </p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input value={name} onChange={(event) => setName(event.target.value)} className="soft-input" />
          <button
            type="button"
            onClick={onGenerate}
            disabled={generating}
            className="soft-button-primary shrink-0 gap-2 sm:!w-auto"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
            {generating ? "Generating..." : "Generate draft"}
          </button>
        </div>
      </div>

      {/* Dataset history */}
      <section className="mt-8">
        <h2 className="text-lg font-semibold text-[var(--ink)]">Datasets</h2>
        <div className="soft-card-flat mt-4 divide-y divide-[var(--line)]">
          {snapshots.length === 0 && (
            <p className="p-6 text-sm text-[var(--ink-muted)]">
              No snapshots yet. Generate a canonical draft above.
            </p>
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
                  {new Date(s.generatedAt ?? s.uploadedAt).toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    timeZone: "Asia/Jakarta",
                  })}{" "}
                  · {s.uploadedBy}
                </p>
                {rows?.find((row) => row._id === s.id)?.liveTotalMembers !== undefined && (
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Live {rows.find((row) => row._id === s.id)?.liveTotalMembers} · delta{" "}
                    {rows.find((row) => row._id === s.id)?.deltaMembers ?? 0} ·{" "}
                    {rows.find((row) => row._id === s.id)?.freshnessStatus ?? "unknown"}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {s.status === "draft" ? (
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
                ) : s.status === "active" ? (
                  <button onClick={() => onArchive(s.id)} className="soft-button-secondary gap-1.5">
                    <Archive className="h-3.5 w-3.5" /> Archive
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
