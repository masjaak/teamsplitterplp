import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/komunitas-mlbb-indonesia")({
  head: () => {
    const canonical = "https://www.pakloginpak.web.id/komunitas-mlbb-indonesia";
    const title = "Komunitas MLBB Indonesia Terbesar Dewasa — Pak Login Pak";
    const description =
      "Mengenal peran komunitas Pak Login Pak dalam peta ekosistem Mobile Legends Indonesia. Menghadirkan vibe bermain game yang sehat, santai, dan positif.";

    const faqs = [
      {
        q: "Apakah Pak Login Pak berbasis di Indonesia?",
        a: "Ya. Kami adalah komunitas nasional Indonesia. Anggota kami tersebar di berbagai wilayah mulai dari Jabodetabek, Jawa Tengah, Jawa Timur, Sumatra, hingga Sulawesi.",
      },
      {
        q: "Apa yang membedakannya dengan grup mabar WhatsApp biasa?",
        a: "Kami menggunakan platform web khusus untuk mengatur pendaftaran room, membagi tim secara seimbang dengan algoritma, dan membuat bagan turnamen secara transparan.",
      },
      {
        q: "Apakah komunitas ini ramah untuk pemula?",
        a: "Tentu saja. Kami menerima anggota dari semua tingkatan rank (dari Epic hingga Mythic Glory/Immortal) dan saling membantu mengasah kemampuan bermain.",
      },
      {
        q: "Di mana saja persebaran anggota Pak Login Pak?",
        a: "Anggota kami tersebar di lebih dari 62 kota di Indonesia. Anda dapat memantau visualisasi sebaran lengkapnya di halaman Peta Distribusi kami.",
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
              name: "Komunitas MLBB Indonesia",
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
  component: KomunitasMlbbIndonesiaPage,
});

function KomunitasMlbbIndonesiaPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-10">
        <header>
          <p className="eyebrow">Komunitas</p>
          <h1 className="hero-display-md mt-1">Komunitas MLBB Indonesia</h1>
        </header>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            Perkembangan Ekosistem MLBB di Indonesia
          </h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Mobile Legends: Bang Bang telah menjadi salah satu game terpopuler di Indonesia yang
            dimainkan oleh berbagai kalangan usia. Seiring bertambahnya usia para pemain generasi
            pertama, segmen gamer dewasa yang menginginkan gameplay tertib tanpa drama semakin
            bertumbuh. Pak Login Pak hadir untuk mengisi ruang tersebut, menawarkan ekosistem yang
            sehat bagi gamer senior.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            Perbedaan Pak Login Pak Dengan Grup Lain
          </h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Kami tidak hanya sekadar menyediakan wadah obrolan mabar. Pak Login Pak memiliki
            aplikasi khusus yang membagi pemain secara seimbang berdasarkan role (Roamer, Goldlaner,
            Explaner, Midlaner, Jungler) dan rank. Selain itu, kami juga memetakan sebaran komunitas
            secara teratur, merekam histori turnamen internal, dan merilis jadwal mabar harian
            secara transparan.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            Ramah Untuk Pemula & Pekerja Sibuk
          </h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Kami mengerti bahwa kehidupan nyata selalu menjadi prioritas utama. Di Pak Login Pak,
            tidak ada aturan keaktifan harian yang ketat. Anggota diperbolehkan mendaftar mabar
            hanya saat benar-benar senggang. Hal ini membuat komunitas kami sangat bersahabat bagi
            mereka yang memiliki kesibukan kerja tinggi.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Pertanyaan Umum (FAQ)</h2>
          <div className="space-y-3">
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah Pak Login Pak berbasis di Indonesia?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Ya. Kami adalah komunitas nasional Indonesia. Anggota kami tersebar di berbagai
                wilayah mulai dari Jabodetabek, Jawa Tengah, Jawa Timur, Sumatra, hingga Sulawesi.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apa yang membedakannya dengan grup mabar WhatsApp biasa?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Kami menggunakan platform web khusus untuk mengatur pendaftaran room, membagi tim
                secara seimbang dengan algoritma, dan membuat bagan turnamen secara transparan.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah komunitas ini ramah untuk pemula?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Tentu saja. Kami menerima anggota dari semua tingkatan rank (dari Epic hingga Mythic
                Glory/Immortal) dan saling membantu mengasah kemampuan bermain.
              </p>
            </details>
            <details className="pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Di mana saja persebaran anggota Pak Login Pak?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Anggota kami tersebar di lebih dari 62 kota di Indonesia. Anda dapat memantau
                visualisasi sebaran lengkapnya di halaman Peta Distribusi kami.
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
            <Link to="/distribution-map" className="soft-button-secondary">
              Peta Distribusi
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
