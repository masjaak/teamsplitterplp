import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/turnamen-mlbb-komunitas")({
  head: () => {
    const canonical = "https://www.pakloginpak.web.id/turnamen-mlbb-komunitas";
    const title = "Turnamen MLBB Komunitas Terbuka — Pak Login Pak";
    const description =
      "Turnamen internal Mobile Legends komunitas Pak Login Pak. Seru, kompetitif secara sehat, adil dengan pembagian tim otomatis, dan berhadiah menarik.";

    const faqs = [
      {
        q: "Apakah turnamen terbuka untuk semua member?",
        a: "Ya! Turnamen internal kami terbuka untuk seluruh member yang sudah terdaftar di database komunitas Pak Login Pak.",
      },
      {
        q: "Apakah ini turnamen esports profesional?",
        a: "Bukan. Ini adalah turnamen semi-kompetitif untuk komunitas (fun league). Tujuannya adalah mempererat keakraban antar member sambil menyalurkan jiwa kompetitif secara sehat.",
      },
      {
        q: "Bagaimana cara memantau hasil pertandingan?",
        a: "Hasil pertandingan, bracket turnamen, dan klasemen mini-league bisa dilihat secara realtime di halaman turnamen dan jadwal di website ini.",
      },
      {
        q: "Apakah sponsor bisa mendukung turnamen ini?",
        a: "Sangat bisa. Kami menyambut baik kerja sama dari brand sponsor untuk memeriahkan hadiah, merchandise, maupun kebutuhan operasional live streaming turnamen.",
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
              name: "Turnamen Komunitas",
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
  component: TurnamenMlbbKomunitasPage,
});

function TurnamenMlbbKomunitasPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-10">
        <header>
          <p className="eyebrow">Aktivitas</p>
          <h1 className="hero-display-md mt-1">Turnamen MLBB Komunitas Terbuka</h1>
        </header>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Konsep Turnamen Internal</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Kami mengadakan mini-league dan turnamen musiman antar member komunitas secara reguler.
            Konsep turnamen kami mengedepankan fairness. Tim dibagikan secara adil menggunakan
            algoritma balancing kami, sehingga kekuatan tim berimbang dan semua orang mendapatkan
            kesempatan bertanding yang sama, tanpa peduli rank tertinggi mereka.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            Budaya Match Night & Komentator Lucu
          </h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Di turnamen Pak Login Pak, pertandingan babak gugur dan grand final disiarkan langsung
            melalui YouTube lengkap dengan casters/komentator dari internal komunitas. Suasana
            'Match Night' kami dipenuhi candaan hangat, obrolan santai bapak-bapak, serta guyonan
            yang membuat suasana kompetitif tetap cair dan menghibur bagi penonton maupun pemain.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Fair Play & Koordinasi Tim Rapi</h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Kami menerapkan peraturan ketat mengenai sportivitas. Taunting berlebihan yang merusak
            suasana bermain tidak diperbolehkan. Anggota diwajibkan berkomunikasi dengan sopan
            melalui Discord/WhatsApp Voice saat pertandingan berlangsung. Inilah cara kami menjaga
            atmosfer turnamen komunitas tetap sehat, positif, dan seru.
          </p>
        </section>

        <section className="soft-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Pertanyaan Umum (FAQ)</h2>
          <div className="space-y-3">
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah turnamen terbuka untuk semua member?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Ya! Turnamen internal kami terbuka untuk seluruh member yang sudah terdaftar di
                database komunitas Pak Login Pak.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah ini turnamen esports profesional?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Bukan. Ini adalah turnamen semi-kompetitif untuk komunitas (fun league). Tujuannya
                adalah mempererat keakraban antar member sambil menyalurkan jiwa kompetitif secara
                sehat.
              </p>
            </details>
            <details className="border-b border-[var(--line)] pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Bagaimana cara memantau hasil pertandingan?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Hasil pertandingan, bracket turnamen, dan klasemen mini-league bisa dilihat secara
                realtime di halaman turnamen dan jadwal di website ini.
              </p>
            </details>
            <details className="pb-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                Apakah sponsor bisa mendukung turnamen ini?
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Sangat bisa. Kami menyambut baik kerja sama dari brand sponsor untuk memeriahkan
                hadiah, merchandise, maupun kebutuhan operasional live streaming turnamen.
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
            <Link to="/sponsor-komunitas-gaming" className="soft-button-secondary">
              Sponsor Komunitas
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
