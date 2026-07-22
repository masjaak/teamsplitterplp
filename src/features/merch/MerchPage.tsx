import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useMerchProducts } from "@/lib/use-merch";
import { ProductSlider } from "./ProductSlider";
import { ProductCard } from "./ProductCard";
import { MerchQuickViewModal } from "./MerchQuickViewModal";
import { getFeaturedProduct } from "@/data/merch";
import type { MerchProduct } from "@/data/merch";

export function MerchPage() {
  const products = useMerchProducts();
  const featured = products.find((p) => p.featured) ?? products[0] ?? null;
  const [quickViewProduct, setQuickViewProduct] = useState<MerchProduct | null>(null);

  const productCount = products.length;
  const isOneProduct = productCount === 1;

  const headingCopy = isOneProduct
    ? "Koleksi Terbaru dari Pak Login Pak."
    : productCount > 1
      ? "Koleksi Pak Login Pak"
      : "Koleksi yang Sedang Disiapkan";

  const subheadingCopy = productCount > 1
    ? "Geser untuk melihat merchandise Pak Login Pak."
    : productCount === 1
      ? "Satu koleksi spesial untuk komunitas."
      : "Koleksi pertama Pak Login Pak akan segera diperkenalkan.";

  const handleQuickView = (p: MerchProduct) => setQuickViewProduct(p);

  return (
    <main className="merch-shell min-h-screen bg-[var(--surface-body)]">
      <MerchNav />

      {/* Hero */}
      <section className="merch-hero relative overflow-hidden bg-[var(--landing-dark)] px-4 py-16 sm:px-6 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <div>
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
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/merch"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2.5 text-sm font-bold text-[var(--landing-dark)] transition-colors hover:bg-[var(--landing-blue-light)] focus-visible:outline-2 focus-visible:outline-[var(--landing-blue)]"
              >
                Lihat Koleksi
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                to="/"
                className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-6 py-2.5 text-sm font-semibold text-white/80 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                Kembali ke Pak Login Pak
              </Link>
            </div>
          </div>
          <div className="merch-hero-visual">
            {featured && featured.images[0] ? (
              <div className="merch-hero-card">
                <div className="merch-hero-card-img-wrap">
                  <img
                    src={featured.images[0].src}
                    alt={featured.images[0].alt}
                    className="merch-hero-card-img"
                  />
                </div>
                <div className="merch-hero-card-info">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    {featured.category}
                  </p>
                  <p className="text-sm font-bold text-[var(--ink)]">{featured.name}</p>
                  <span className="merch-hero-card-badge">
                    {featured.status === "in_development"
                      ? "In Development"
                      : featured.status === "preview"
                        ? "Preview"
                        : "Coming Soon"}
                  </span>
                </div>
              </div>
            ) : (
              <div className="merch-hero-placeholder">
                <div className="merch-hero-placeholder-icon">
                  <span className="text-xl font-black text-[var(--landing-blue)]">PLP</span>
                </div>
                <p className="text-sm font-semibold text-white/60">Koleksi Sedang Disiapkan</p>
                <p className="text-xs text-white/40">Merch perdana akan segera diperkenalkan.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Product Showcase */}
      <section id="merch-showcase" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--ink-muted)]">
              OFFICIAL MERCH
            </p>
            <h2 className="mt-1 text-[clamp(1.5rem,3vw,2.5rem)] font-black leading-tight tracking-tight text-[var(--ink)]">
              {headingCopy}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {subheadingCopy}
            </p>
          </div>
        </div>

        <div className="mt-2">
          {productCount > 0 ? (
            isOneProduct ? (
              <div className="merch-one-product">
                <div className="merch-one-product-grid">
                  <div>
                    <ProductCard product={products[0]} onQuickView={handleQuickView} />
                  </div>
                  <div className="merch-one-product-editorial">
                    <p className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--landing-blue)]">
                      SATU KOLEKSI
                    </p>
                    <h3 className="mt-2 text-[clamp(1.25rem,2.5vw,1.75rem)] font-black leading-tight tracking-tight text-[var(--landing-dark)]">
                      {products[0].name}
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                      {products[0].description}
                    </p>
                    {products[0].story && (
                      <div className="merch-one-product-story">
                        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                          Cerita Produk
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
                          {products[0].story}
                        </p>
                      </div>
                    )}
                    {products[0].materials && (
                      <div className="merch-one-product-detail">
                        <span className="text-xs font-semibold text-[var(--ink-muted)]">Bahan</span>
                        <span className="text-sm text-[var(--ink-secondary)]">{products[0].materials}</span>
                      </div>
                    )}
                    {products[0].productionNote && (
                      <div className="merch-one-product-detail">
                        <span className="text-xs font-semibold text-[var(--ink-muted)]">Catatan Produksi</span>
                        <span className="text-sm text-[var(--ink-secondary)]">{products[0].productionNote}</span>
                      </div>
                    )}
                    <div className="merch-one-product-cta">
                      <p className="text-xs text-[var(--ink-muted)]">Status Produksi</p>
                      <p className="text-sm font-bold text-[var(--landing-dark)]">
                        {products[0].releaseLabel ?? "Coming Soon"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <ProductSlider products={products} onQuickView={handleQuickView} />
            )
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

        {productCount > 0 && (
          <div className="mt-16 sm:mt-20">
            <MerchStory />
          </div>
        )}
      </section>

      <MerchQuickViewModal
        product={quickViewProduct}
        open={quickViewProduct !== null}
        onOpenChange={(open) => { if (!open) setQuickViewProduct(null); }}
      />

      {/* Coming Soon Info */}
      <section className="bg-[var(--landing-dark)] px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--landing-blue)]">
              PEMESANAN
            </p>
            <h2 className="mt-3 text-[clamp(1.25rem,2.5vw,2rem)] font-black leading-tight tracking-tight text-white">
              Segera Dibuka
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--landing-muted)]">
              Detail harga, ukuran, dan jadwal pemesanan akan diumumkan setelah produksi siap.
            </p>
            <Link
              to="/sign-in"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2.5 text-sm font-bold text-[var(--landing-dark)] transition-colors hover:bg-[var(--landing-blue-light)] focus-visible:outline-2 focus-visible:outline-[var(--landing-blue)]"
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
    <div className="merch-story">
      <p className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--ink-muted)]">
        CERITA KOMUNITAS
      </p>
      <h3 className="merch-story-heading">Bukan Sekadar Logo di Kaos.</h3>
      <div className="merch-story-body">
        <p>
          Merch Pak Login Pak bukan cuma logo yang ditempel ke kaos. Setiap produknya diambil dari
          kebiasaan, candaan, event, dan momen mabar komunitas.
        </p>
      </div>
      <div className="merch-story-principles">
        <div className="merch-story-principle">
          <div className="merch-story-principle-icon">
            <span>01</span>
          </div>
          <div>
            <p className="text-sm font-bold text-[var(--ink)]">Dibuat dari cerita komunitas</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Setiap produk terinspirasi dari aktivitas dan momen nyata bapak-bapak PLP.
            </p>
          </div>
        </div>
        <div className="merch-story-principle">
          <div className="merch-story-principle-icon">
            <span>02</span>
          </div>
          <div>
            <p className="text-sm font-bold text-[var(--ink)]">Dikembangkan untuk kebutuhan member</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Bukan sekadar merchandise—tapi perlengkapan yang relevan untuk komunitas.
            </p>
          </div>
        </div>
        <div className="merch-story-principle">
          <div className="merch-story-principle-icon">
            <span>03</span>
          </div>
          <div>
            <p className="text-sm font-bold text-[var(--ink)]">Diproduksi secara bertahap</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Setiap koleksi diproduksi terbatas sesuai prioritas dan kebutuhan komunitas.
            </p>
          </div>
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
