import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/komunitas-mobile-legends-bapak-bapak")({
  head: () => {
    const canonical = "https://www.pakloginpak.web.id/komunitas-mobile-legends-bapak-bapak";
    const title = "Komunitas Mobile Legends Bapak-Bapak — Pak Login Pak";
    const description =
      "Tempat mabar MLBB khusus bapak-bapak dan dewasa di Indonesia. Main santai, komunikasi rapi, no toxic, dan anti drama.";

    const faqs = [
      {
        q: "Apakah komunitas ini hanya untuk bapak-bapak?",
        a: "Meskipun nama kami Pak Login Pak, komunitas ini terbuka untuk siapa saja pemain dewasa atau yang berpikiran dewasa yang menginginkan suasana mabar tanpa toxic dan drama.",
      },
      {
        q: "Apakah pemain kasual boleh bergabung?",
        a: "Sangat boleh! Komunitas kami didominasi oleh pemain kasual dan pekerja yang bermain untuk hiburan setelah seharian bekerja.",
      },
      {
        q: "Apakah komunitas ini fokus push rank atau seru-seruan?",
        a: "Kami memprioritaskan keseruan dan kebersamaan. Kami tetap berusaha menang dan bermain serius di setiap game, namun tidak pernah menyalahkan satu sama lain.",
      },
      {
        q: "Di mana bisa memantau update komunitas?",
        a: "Update terbaru turnamen, mabar, dan distribusi anggota bisa dipantau langsung di web ini serta melalui grup WhatsApp & Discord resmi kami.",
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
              name: "Komunitas Bapak-Bapak",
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
  component: KomunitasBapakBapakPage,
});

function KomunitasBapakBapakPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-10">
        <header>
          <p className="eyebrow">Komunitas</p>
          <h1 className="hero-display-md mt-1">Komunitas Mobile Legends Bapak-Bapak</h1>
        </header>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Mengapa Pak Login Pak Hadir?</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Kami memahami bahwa gamer dewasa memiliki keterbatasan waktu dan prioritas yang berbeda.
            Pak Login Pak hadir sebagai oase bagi para pemain Mobile Legends dewasa yang rindu akan
            suasana bermain game yang santai, bebas dari toxic child, makian, dan perdebatan tidak
            penting. Di sini, kalah ataupun menang tetap disambut dengan canda tawa hangat khas
            bapak-bapak.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Siapa Saja yang Bergabung?</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Komunitas kami terdiri dari para bapak, pekerja kantoran, wirausahawan, profesional,
            hingga mahasiswa tingkat akhir yang menyukai Mobile Legends. Kami menyatukan pemain dari
            berbagai daerah di Indonesia dengan latar belakang berbeda, namun dipersatukan oleh
            keinginan bermain game secara sehat dan menghibur.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Sistem Mabar Rapi & Terstruktur</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Agar sesi mabar berjalan lancar dan berimbang, kami menggunakan sistem otomatis yang
            membantu membagi tim berdasarkan tier rank (Mythic, Legend, Epic) dan role favorit.
            Tidak ada lagi rebutan role hyper atau roamer. Semua terbagi adil dengan sistem
            auto-balance andalan kami.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Pertanyaan Umum (FAQ)</h2>
          <div className="space-y-3">
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah komunitas ini hanya untuk bapak-bapak?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Meskipun nama kami Pak Login Pak, komunitas ini terbuka untuk siapa saja pemain
                dewasa atau yang berpikiran dewasa yang menginginkan suasana mabar tanpa toxic dan
                drama.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah pemain kasual boleh bergabung?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Sangat boleh! Komunitas kami didominasi oleh pemain kasual dan pekerja yang bermain
                untuk hiburan setelah seharian bekerja.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah komunitas ini fokus push rank atau seru-seruan?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Kami memprioritaskan keseruan dan kebersamaan. Kami tetap berusaha menang dan
                bermain serius di setiap game, namun tidak pernah menyalahkan satu sama lain.
              </p>
            </details>
            <details className="pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Di mana bisa memantau update komunitas?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Update terbaru turnamen, mabar, dan distribusi anggota bisa dipantau langsung di web
                ini serta melalui grup WhatsApp & Discord resmi kami.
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
            <Link to="/mabar-mlbb-malam" className="soft-button-secondary">
              Mabar MLBB Malam
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
