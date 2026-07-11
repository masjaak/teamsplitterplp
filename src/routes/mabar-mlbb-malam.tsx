import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/mabar-mlbb-malam")({
  head: () => {
    const canonical = "https://www.pakloginpak.web.id/mabar-mlbb-malam";
    const title = "Mabar MLBB Malam Hari Bapak-Bapak — Pak Login Pak";
    const description =
      "Sesi mabar santai tapi rapi setiap malam untuk bapak-bapak dan pekerja kantoran di Indonesia. Cari teman push rank dewasa pasca jam kerja.";

    const faqs = [
      {
        q: "Jam berapa biasanya komunitas mulai mabar?",
        a: "Mabar malam biasanya dimulai sekitar pukul 20:00 atau 21:00 WIB, menyesuaikan waktu luang bapak-bapak setelah menyelesaikan pekerjaan dan tugas keluarga.",
      },
      {
        q: "Apakah boleh bermain secara kasual saja?",
        a: "Sangat boleh. Anggota kami banyak yang bermain secara kasual untuk melepas penat setelah beraktivitas seharian.",
      },
      {
        q: "Apakah solo player bisa ikut mabar?",
        a: "Bisa banget! Sistem kami dirancang khusus agar solo player bisa mendaftar dengan mudah dan otomatis disatukan ke dalam tim berimbang.",
      },
      {
        q: "Bagaimana cara mendaftar sesi mabar malam?",
        a: "Cukup kunjungi halaman jadwal kami di web ini, pilih room yang sedang aktif, isi data pendaftaran singkat, dan ikuti instruksi mabar.",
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
              name: "Mabar MLBB Malam",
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
  component: MabarMlbbMalamPage,
});

function MabarMlbbMalamPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-10">
        <header>
          <p className="eyebrow">Aktivitas</p>
          <h1 className="hero-display-md mt-1">Mabar MLBB Malam Hari</h1>
        </header>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Kultur Mabar Malam Bapak-Bapak</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Bagi bapak-bapak dan pekerja kantoran, malam hari adalah waktu emas untuk bersantai
            setelah menuntaskan rutinitas pekerjaan dan waktu bersama keluarga. Kultur mabar malam
            di Pak Login Pak menyediakan ruang bagi mereka untuk bermain Mobile Legends dengan
            damai, tanpa terganggu oleh teriakan atau sikap kekanak-kanakan yang sering ditemui saat
            bermain solo queue.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Suasana Kasual Tapi Terkoordinasi</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Meskipun bermain santai, koordinasi tim tetap berjalan rapi. Melalui voice chat di
            Discord, para member merencanakan draf pick, membagi lane, hingga berteriak menyemangati
            satu sama lain saat team fight. Menariknya, obrolan kami tidak hanya berputar di seputar
            game, melainkan juga diselingi tips karir, cerita keluarga, hingga humor renyah khas
            bapak-bapak.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            Kenapa Mabar Bersama Dewasa Lebih Menyenangkan?
          </h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Bermain dengan sesama pemain dewasa membawa vibe yang berbeda. Toleransi terhadap
            kesalahan sangat tinggi; jika ada teman satu tim yang mati konyol atau salah menggunakan
            spell, respon yang muncul bukanlah makian, melainkan gurauan bersahabat. Kami
            mengutamakan respek dan kewarasan emosional dalam bermain game.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Pertanyaan Umum (FAQ)</h2>
          <div className="space-y-3">
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Jam berapa biasanya komunitas mulai mabar?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Mabar malam biasanya dimulai sekitar pukul 20:00 atau 21:00 WIB, menyesuaikan waktu
                luang bapak-bapak setelah menyelesaikan pekerjaan dan tugas keluarga.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah boleh bermain secara kasual saja?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Sangat boleh. Anggota kami banyak yang bermain secara kasual untuk melepas penat
                setelah beraktivitas seharian.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah solo player bisa ikut mabar?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Bisa banget! Sistem kami dirancang khusus agar solo player bisa mendaftar dengan
                mudah dan otomatis disatukan ke dalam tim berimbang.
              </p>
            </details>
            <details className="pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Bagaimana cara mendaftar sesi mabar malam?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Cukup kunjungi halaman jadwal kami di web ini, pilih room yang sedang aktif, isi
                data pendaftaran singkat, dan ikuti instruksi mabar.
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
            <Link to="/jadwal-turnamen" className="soft-button-secondary">
              Jadwal Turnamen
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
