import { Link } from "@tanstack/react-router";

export function ProductNotFound() {
  return (
    <main className="min-h-screen bg-[var(--surface-body)]">
      <header className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
            <img src="/plp-logo.png" alt="" className="h-6 w-6" />
            Pak Login Pak
          </Link>
        </div>
      </header>
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="text-5xl font-black text-[var(--ink)]">404</h1>
        <h2 className="mt-4 text-xl font-bold text-[var(--ink)]">Merch Tidak Ditemukan</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Produk yang kamu cari belum tersedia atau sudah dipindahkan.
        </p>
        <Link
          to="/merch"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--action)] px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[var(--action-hover)]"
        >
          Lihat Semua Merch
        </Link>
      </div>
    </main>
  );
}
