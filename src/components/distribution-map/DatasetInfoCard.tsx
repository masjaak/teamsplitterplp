import { Database } from "lucide-react";

interface DatasetInfoCardProps {
  name: string;
  uploadedBy: string;
  uploadedAt: number;
  totalMembers: number;
}

export function DatasetInfoCard({
  name,
  uploadedBy,
  uploadedAt,
  totalMembers,
}: DatasetInfoCardProps) {
  const updated = new Date(uploadedAt).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

  const fields = [
    { label: "Updated", value: updated },
    { label: "Uploaded by", value: uploadedBy },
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
            Current Dataset
          </p>
          <p className="text-lg font-semibold text-[var(--ink)]">{name}</p>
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
