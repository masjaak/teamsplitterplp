export function VerificationLoadingState({ authLoading }: { authLoading: boolean }) {
  return (
    <div className="mt-4 space-y-3" aria-busy="true">
      <p className="text-sm text-[var(--ink-muted)]">
        {authLoading ? "Menunggu sesi admin..." : "Sedang memuat data verifikasi..."}
      </p>
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
        <div className="h-4 w-48 animate-pulse rounded bg-[var(--line)]" />
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
        </div>
      </div>
    </div>
  );
}

export function SearchEmptyState({
  keyword,
  onClearSearch,
}: {
  keyword: string;
  onClearSearch: () => void;
}) {
  return (
    <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
      <p>Tidak ada member yang cocok dengan “{keyword}” di kategori ini.</p>
      <button type="button" onClick={onClearSearch} className="soft-button-secondary mt-3 text-xs">
        Hapus pencarian
      </button>
    </div>
  );
}

export function SearchErrorState({
  searchActive,
  retrying,
  onRetry,
  onClearSearch,
}: {
  searchActive: boolean;
  retrying: boolean;
  onRetry: () => void;
  onClearSearch: () => void;
}) {
  return (
    <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
      <p>
        {searchActive
          ? "Pencarian member gagal dimuat. Coba lagi atau hapus pencarian."
          : "Data bucket member gagal dimuat. Coba lagi."}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={retrying}
          onClick={onRetry}
          className="soft-button-secondary text-xs disabled:opacity-50"
        >
          {retrying ? "Mencoba..." : "Coba Lagi"}
        </button>
        {searchActive ? (
          <button type="button" onClick={onClearSearch} className="soft-button-secondary text-xs">
            Hapus pencarian
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function CountErrorState({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  return (
    <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
      <p>Ringkasan verifikasi gagal dimuat.</p>
      <button
        type="button"
        disabled={retrying}
        onClick={onRetry}
        className="soft-button-secondary mt-2 text-xs disabled:opacity-50"
      >
        {retrying ? "Mencoba..." : "Coba Lagi"}
      </button>
    </div>
  );
}

export function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "emerald" | "amber" | "sky" | "rose";
}) {
  const toneClass =
    tone === "emerald"
      ? "text-emerald-600"
      : tone === "amber"
        ? "text-amber-600"
        : tone === "sky"
          ? "text-sky-600"
          : tone === "rose"
            ? "text-rose-600"
            : "text-[var(--ink)]";
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2">
      <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">{label}</p>
      <p className={"text-lg font-bold " + toneClass}>{value}</p>
    </div>
  );
}
