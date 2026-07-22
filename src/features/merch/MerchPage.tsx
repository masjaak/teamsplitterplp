import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronRight } from "lucide-react";
import { useMerchProducts } from "@/lib/use-merch";
import { ProductSlider } from "./ProductSlider";

export function MerchPage() {
  const products = useMerchProducts();

  const handleScrollToShowcase = () => {
    const el = document.getElementById("merch-showcase");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <main className="merch-shell min-h-screen bg-[var(--surface-body)]">
      <MerchNav />

      {/* Hero */}
      <section className="merch-hero relative overflow-hidden bg-[var(--landing-dark)] px-4 py-20 sm:px-6 sm:py-28">
        <div className="mx-auto max-w-6xl">
          <p className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--landing-blue)]">
            PAK LOGIN PAK MERCH
          </p>
          <h1 className="mt-4 text-[clamp(2rem,5vw,3.5rem)] font-black leading-tight tracking-tight text-white">
            Bawa Vibe Mabar
            <br />
            ke Dunia Nyata.
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[var(--landing-muted)]">
            Koleksi merchandise resmi Pak Login Pak yang dibuat dari cerita, aktivitas, dan
            kekacauan mabar komunitas.
          </p>
          <p className="mt-2 text-sm text-[var(--landing-blue-light)]/70">
            Koleksi pertama sedang dipersiapkan.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleScrollToShowcase}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2.5 text-sm font-bold text-[var(--landing-dark)] transition-colors hover:bg-[var(--landing-blue-light)] focus-visible:outline-2 focus-visible:outline-[var(--landing-blue)]"
            >
              Lihat Koleksi
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
            <Link
              to="/"
              className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-6 py-2.5 text-sm font-semibold text-white/80 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
            >
              Kembali ke Pak Login Pak
            </Link>
          </div>
        </div>
      </section>

      {/* Product Slider */}
      <section id="merch-showcase" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="mb-2">
          <p className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--ink-muted)]">
            OFFICIAL MERCH
          </p>
        </div>
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-[clamp(1.5rem,3vw,2.5rem)] font-black leading-tight tracking-tight text-[var(--ink)]">
              Koleksi yang Sedang Disiapkan
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
              Geser untuk melihat merchandise Pak Login Pak yang sedang dan akan diproduksi.
            </p>
          </div>
        </div>

        <div className="mt-8">
          {products.length > 0 ? (
            <ProductSlider products={products} />
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--line-strong)] p-12 text-center">
              <p className="text-lg font-bold text-[var(--ink)]">Merch Sedang Dipersiapkan</p>
              <p className="text-sm text-[var(--ink-secondary)]">
                Koleksi pertama Pak Login Pak akan segera diperkenalkan.
              </p>
              <Link
                to="/"
                className="soft-button-primary mt-2 inline-flex min-h-11 items-center"
              >
                Kembali ke Halaman Utama
              </Link>
            </div>
          )}
        </div>

        {products.length > 0 && (
          <div className="mt-12">
            <MerchStory />
          </div>
        )}
      </section>

      {/* Coming Soon Info */}
      <section className="border-t border-[var(--line)] bg-white px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-[clamp(1.25rem,2.5vw,2rem)] font-black leading-tight tracking-tight text-[var(--ink)]">
              Pemesanan Segera Dibuka
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
              Detail harga, ukuran, dan jadwal pemesanan akan diumumkan setelah produksi siap.
            </p>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">
              Ketika sistem pemesanan dibuka, update akan tersedia melalui aplikasi dan Inbox Pak
              Login Pak.
            </p>
            <Link
              to="/sign-in"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--action)] px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[var(--action-hover)] focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
            >
              Masuk ke Aplikasi PLP
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      <MerchFooter />
    </main>
  );
}

function MerchStory() {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-white p-6 sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--ink-muted)]">
        CERITA KOMUNITAS
      </p>
      <p className="mt-3 text-[15px] leading-7 text-[var(--ink-secondary)]">
        Merch Pak Login Pak bukan cuma logo yang ditempel ke kaos. Setiap produknya diambil dari
        kebiasaan, candaan, event, dan momen mabar komunitas.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-sm font-bold text-[var(--ink)]">Dibuat dari cerita komunitas</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
            Setiap produk terinspirasi dari aktivitas dan momen nyata bapak-bapak PLP.
          </p>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-sm font-bold text-[var(--ink)]">Diproduksi secara terbatas</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
            Beberapa koleksi dapat diproduksi terbatas sesuai kebutuhan komunitas.
          </p>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-sm font-bold text-[var(--ink)]">Diprioritaskan untuk member PLP</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
            Member PLP akan mendapat akses dan informasi pemesanan lebih awal.
          </p>
        </div>
      </div>
    </div>
  );
}

function MerchNav() {
  return (
    <header className="merch-nav sticky top-0 z-40 border-b border-[var(--line)] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
          <img src="/plp-logo.png" alt="" className="h-6 w-6" />
          <span className="hidden sm:inline">Pak Login Pak</span>
        </Link>
        <nav aria-label="Merch navigation" className="flex items-center gap-4">
          <Link
            to="/"
            className="text-sm font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
          >
            Home
          </Link>
          <Link
            to="/merch"
            className="text-sm font-bold text-[var(--ink)]"
            aria-current="page"
          >
            Merch
          </Link>
          <Link
            to="/sign-in"
            className="rounded-full bg-[var(--action)] px-4 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--action-hover)]"
          >
            Apps
          </Link>
        </nav>
      </div>
    </header>
  );
}

function MerchFooter() {
  return (
    <footer className="border-t border-[var(--line)] bg-[var(--surface)] px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
            <img src="/plp-logo.png" alt="" className="h-6 w-6" />
            Pak Login Pak
          </Link>
          <nav aria-label="Footer navigation" className="flex gap-4">
            <Link to="/" className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]">
              Home
            </Link>
            <Link
              to="/merch"
              className="text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              Merch
            </Link>
            <a
              href="https://www.instagram.com/pakloginpak"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              Instagram
            </a>
          </nav>
        </div>
        <p className="mt-6 text-xs text-[var(--ink-muted)]">
          &copy; 2026 Pak Login Pak. All Rights Reserved.
        </p>
      </div>
    </footer>
  );
}
