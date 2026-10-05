import { useEffect, useState, type ReactNode } from "react";
import { Image as ImageIcon } from "lucide-react";

export function AssetImagePreview({
  label,
  imageUrl,
  recommendedRatio,
}: {
  label: string;
  imageUrl: string | null;
  recommendedRatio: string;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [imageUrl]);
  const aspectRatio = recommendedRatio.includes(":")
    ? recommendedRatio.replace(":", " / ")
    : "4 / 3";

  return (
    <div
      className="relative overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]"
      style={{ aspectRatio }}
    >
      {imageUrl && !imageFailed ? (
        <img
          src={imageUrl}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center text-[var(--ink-muted)]">
          <ImageIcon className="h-5 w-5" />
          <span className="text-[10px] font-semibold leading-tight">{label} belum ada</span>
          <span className="text-[10px] leading-tight">{recommendedRatio}</span>
        </div>
      )}
      <span className="absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-black text-[var(--ink)]">
        {label}
      </span>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-muted)]">{label}</span>
      {children}
    </label>
  );
}
