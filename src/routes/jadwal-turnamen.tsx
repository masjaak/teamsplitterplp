import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/jadwal-turnamen")({
  head: () => {
    const canonical = "https://www.pakloginpak.web.id/jadwal-turnamen";
    const title = "Jadwal Turnamen MLBB Komunitas Harian — Pak Login Pak";
    const description =
      "Jadwal turnamen internal, mini-league, dan agenda mabar malam komunitas Pak Login Pak. Temukan waktu tanding dan tautan streaming langsung.";

    const faqs = [
      {
        q: "Di mana anggota bisa melihat jadwal terbaru?",
        a: "Jadwal mabar harian dan turnamen internal terupdate bisa diakses secara langsung melalui halaman Jadwal khusus di website ini.",
      },
      {
        q: "Apakah jadwal pertandingan bersifat tetap?",
        a: "Jadwal mabar biasanya berjalan tepat waktu sesuai jam yang tertera (biasanya jam main mulai pukul 20:00 atau 21:00 WIB setelah koordinasi di grup).",
      },
      {
        q: "Apakah update dibagikan sebelum match night?",
        a: "Ya. Halaman room mabar akan di-lock secara otomatis ketika kuota terpenuhi atau deadline pendaftaran habis sebelum pertandingan dimulai.",
      },
      {
        q: "Apakah non-anggota bisa menonton pertandingan?",
        a: "Ya! Pertandingan seru dan turnamen grand final biasanya ditayangkan di saluran YouTube resmi Pak Login Pak dan terbuka untuk umum.",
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
              name: "Jadwal Turnamen",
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
  component: JadwalTurnamenPage,
});

function JadwalTurnamenPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-10">
        <header>
          <p className="eyebrow">Informasi</p>
          <h1 className="hero-display-md mt-1">Jadwal Turnamen & Mabar</h1>
        </header>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            Di Mana Jadwal Terupdate Diumumkan?
          </h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Kami mengintegrasikan jadwal turnamen dan room mabar langsung di dalam platform web Pak
            Login Pak. Setiap kali admin membuat sesi baru, jadwal akan diperbarui secara realtime.
            Anggota dapat memantau status room apakah sedang dibuka (Open), penuh (Penuh), berjalan
            (Berjalan), atau sudah selesai (Selesai).
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Agenda Mingguan & Match Night</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Aktivitas rutin kami meliputi mabar harian (setiap malam) serta mini-tournament di akhir
            pekan. Untuk pertandingan turnamen babak gugur, kami menetapkan jadwal khusus agar semua
            peserta bisa bersiap dan pemirsa dari komunitas dapat berkumpul di livestream YouTube
            untuk mendukung tim favorit mereka.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Cara Anggota Mengikuti Jadwal</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Agar tidak ketinggalan sesi mabar, web platform kami menyediakan fitur 'Add to Calendar'
            (Google Calendar dan file .ics). Anggota terdaftar juga akan menerima pengingat melalui
            WhatsApp sebelum pertandingan dimulai agar koordinasi tim tetap berjalan tepat waktu.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Pertanyaan Umum (FAQ)</h2>
          <div className="space-y-3">
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Di mana anggota bisa melihat jadwal terbaru?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Jadwal mabar harian dan turnamen internal terupdate bisa diakses secara langsung
                melalui halaman Jadwal khusus di website ini.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah jadwal pertandingan bersifat tetap?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Jadwal mabar biasanya berjalan tepat waktu sesuai jam yang tertera (biasanya jam
                main mulai pukul 20:00 atau 21:00 WIB setelah koordinasi di grup).
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah update dibagikan sebelum match night?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Ya. Halaman room mabar akan di-lock secara otomatis ketika kuota terpenuhi atau
                deadline pendaftaran habis sebelum pertandingan dimulai.
              </p>
            </details>
            <details className="pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah non-anggota bisa menonton pertandingan?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Ya! Pertandingan seru dan turnamen grand final biasanya ditayangkan di saluran
                YouTube resmi Pak Login Pak dan terbuka untuk umum.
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
            <Link to="/turnamen-mlbb-komunitas" className="soft-button-secondary">
              Turnamen MLBB
            </Link>
            <Link to="/jadwal" className="soft-button-secondary">
              Buka Jadwal Live
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
