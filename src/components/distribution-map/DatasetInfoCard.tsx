import { Database } from "lucide-react";

interface DatasetInfoCardProps {
  name: string;
  uploadedBy: string;
  uploadedAt: number;
  generatedAt?: number;
  publishedAt?: number;
  freshnessStatus?: "fresh" | "outdated" | "unknown";
  totalMembers: number;
  sourceFingerprint?: string;
  live?: boolean;
}

export function DatasetInfoCard({
  name,
  uploadedBy,
  uploadedAt,
  generatedAt,
  publishedAt,
  freshnessStatus,
  totalMembers,
  sourceFingerprint,
  live = false,
}: DatasetInfoCardProps) {
  const updated = new Date(publishedAt ?? generatedAt ?? uploadedAt).toLocaleString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });

  const fields = [
    { label: live ? "Source" : "Uploaded by", value: live ? "Live canonical projection" : uploadedBy },
    { label: "Total members", value: totalMembers.toLocaleString() },
  ];

  return (
    <div className="soft-card flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)]">
          <Database className="h-5 w-5 text-[var(--ink-muted)]" />
        </div>
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            {live ? "LIVE MEMBER DATA" : "Current Dataset"}
          </p>
          <p className="text-lg font-semibold text-[var(--ink)]">{name}</p>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Data diperbarui pada {updated} WIB
            {freshnessStatus === "outdated" ? " · menunggu publikasi data terbaru" : ""}
          </p>
          {sourceFingerprint && (
            <p className="mt-1 text-[10px] text-[var(--ink-muted)]">Projection {sourceFingerprint}</p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        {fields.map((f) => (
          <div key={f.label}>
            <p className="text-xs text-[var(--ink-muted)]">{f.label}</p>
            <p className="text-sm font-semibold text-[var(--ink)]">{f.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
