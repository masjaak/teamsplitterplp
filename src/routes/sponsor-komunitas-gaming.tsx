import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/sponsor-komunitas-gaming")({
  head: () => {
    const canonical = "https://www.pakloginpak.web.id/sponsor-komunitas-gaming";
    const title = "Sponsor & Kemitraan Komunitas Gaming — Pak Login Pak";
    const description =
      "Peluang kolaborasi sponsor untuk brand yang ingin mendukung komunitas Mobile Legends dewasa (bapak-bapak) di Indonesia.";

    const faqs = [
      {
        q: "Brand apa saja yang cocok bekerja sama dengan Pak Login Pak?",
        a: "Brand di bidang teknologi, gaming gear, F&B, lifestyle, produk kebutuhan keluarga, hingga layanan profesional sangat cocok dengan profil demografi anggota kami yang berusia dewasa.",
      },
      {
        q: "Apakah sponsor bisa mendukung hadiah turnamen?",
        a: "Ya. Dukungan dalam bentuk produk, voucher, merchandise, maupun dana pembinaan sangat kami apresiasi untuk memotivasi sportivitas anggota.",
      },
      {
        q: "Apakah sponsor bisa mendukung konten live streaming?",
        a: "Bisa sekali. Kami menyediakan slot penempatan logo, overlay branding, ad-lib pembacaan sponsor oleh caster, serta promosi di media sosial komunitas selama turnamen berlangsung.",
      },
      {
        q: "Di mana brand dapat menghubungi komunitas?",
        a: "Perwakilan brand dapat menghubungi kami melalui pesan langsung (DM) ke Instagram resmi kami atau melalui tautan Lapor/Kontak Admin di halaman Beranda.",
      },
    ];

    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebPage",
          "@id": `${canonical}#webpage`,
          url: canonical,
          name: title,
          description: description,
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: "Home",
              item: "https://www.pakloginpak.web.id/",
            },
            {
              "@type": "ListItem",
              position: 2,
              name: "Sponsor Komunitas Gaming",
              item: canonical,
            },
          ],
        },
        {
          "@type": "FAQPage",
          mainEntity: faqs.map((faq) => ({
            "@type": "Question",
            name: faq.q,
            acceptedAnswer: {
              "@type": "Answer",
              text: faq.a,
            },
          })),
        },
      ],
    };

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonical },
        { property: "og:image", content: "https://www.pakloginpak.web.id/og-image.png" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: "https://www.pakloginpak.web.id/og-image.png" },
        { name: "robots", content: "index, follow" },
      ],
      links: [{ rel: "canonical", href: canonical }],
      scripts: [
        {
          children: JSON.stringify(jsonLd),
          type: "application/ld+json",
        },
      ],
    };
  },
  component: SponsorKomunitasGamingPage,
});

function SponsorKomunitasGamingPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-10">
        <header>
          <p className="eyebrow">Kolaborasi</p>
          <h1 className="hero-display-md mt-1">Sponsor & Kemitraan Komunitas</h1>
        </header>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Kenapa Mendukung Pak Login Pak?</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Anggota Pak Login Pak didominasi oleh segmen bapak-bapak, profesional muda,
            wirausahawan, dan pekerja dewasa. Kelompok demografis ini memiliki daya beli (purchasing
            power) yang mandiri, loyalitas tinggi terhadap brand, serta ketertarikan kuat pada
            teknologi, produk penunjang produktivitas, keluarga, dan hiburan sehat.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Peluang Sponsor & Kemitraan</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Kami membuka pintu kolaborasi bagi brand yang ingin menaruh atensi di ekosistem gaming
            kami. Peluang meliputi sponsor hadiah turnamen internal (seperti voucher, gaming gear,
            atau saldo), seragam (jersey) branding untuk tim komunitas, hingga kampanye promosi
            khusus yang relevan dengan komunitas bapak-bapak.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Visibilitas Konten & Komunitas</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Dengan sebaran anggota aktif di lebih dari 62 kota di Indonesia dan ratusan ribu views
            pada livestream pertandingan turnamen kami, brand Anda akan dipresentasikan dengan cara
            yang positif dan natural. Kami menghindari paparan brand yang agresif dan mengutamakan
            ulasan berkualitas tinggi yang bernilai bagi anggota.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Pertanyaan Umum (FAQ)</h2>
          <div className="space-y-3">
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Brand apa saja yang cocok bekerja sama dengan Pak Login Pak?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Brand di bidang teknologi, gaming gear, F&B, lifestyle, produk kebutuhan keluarga,
                hingga layanan profesional sangat cocok dengan profil demografi anggota kami yang
                berusia dewasa.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah sponsor bisa mendukung hadiah turnamen?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Ya. Dukungan dalam bentuk produk, voucher, merchandise, maupun dana pembinaan sangat
                kami apresiasi untuk memotivasi sportivitas anggota.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah sponsor bisa mendukung konten live streaming?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Bisa sekali. Kami menyediakan slot penempatan logo, overlay branding, ad-lib
                pembacaan sponsor oleh caster, serta promosi di media sosial komunitas selama
                turnamen berlangsung.
              </p>
            </details>
            <details className="pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Di mana brand dapat menghubungi komunitas?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Perwakilan brand dapat menghubungi kami melalui pesan langsung (DM) ke Instagram
                resmi kami atau melalui tautan Lapor/Kontak Admin di halaman Beranda.
              </p>
            </details>
          </div>
        </section>

        <div className="flex flex-col gap-2 pt-4">
          <h3 className="text-sm font-bold text-[var(--ink)]">Halaman Terkait:</h3>
          <div className="flex flex-wrap gap-2">
            <Link to="/" className="soft-button-secondary">
              Beranda
            </Link>
            <Link to="/komunitas-mobile-legends-bapak-bapak" className="soft-button-secondary">
              Komunitas Bapak-Bapak
            </Link>
            <Link to="/turnamen-mlbb-komunitas" className="soft-button-secondary">
              Turnamen MLBB
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
