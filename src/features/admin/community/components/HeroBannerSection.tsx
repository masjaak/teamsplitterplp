import { Image as ImgIcon, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";

export function HeroBannerSection({
  imageUrl,
  busy,
  onClear,
  onUpload,
}: {
  imageUrl: string | null | undefined;
  busy: boolean;
  onClear: () => Promise<void>;
  onUpload: (file: File) => unknown;
}) {
  return (
    <section className="soft-card p-5 sm:p-6">
      <h2 className="text-base font-bold text-[var(--ink)]">Hero Banner</h2>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Banner paling atas di homepage user. Ratio 16:9, max 5MB.
      </p>
      {imageUrl ? (
        <div className="relative mt-3 aspect-[16/9] w-full overflow-hidden rounded-xl border border-[var(--line)]">
          <img src={imageUrl} alt="Hero banner" className="h-full w-full object-cover" />
          <button
            type="button"
            onClick={async () => {
              if (!confirm("Hapus hero banner?")) return;
              try {
                await onClear();
                toast.success("Hero banner dihapus.");
              } catch (error) {
                toast.error(extractErrorMessage(error, "Gagal hapus hero banner."));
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
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onUpload(file);
            event.target.value = "";
          }}
        />
      </label>
    </section>
  );
}
