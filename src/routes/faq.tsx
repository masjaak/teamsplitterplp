// /faq — public FAQ page. Shares the PLP_FAQ data with the landing.
import { createFileRoute, Link } from "@tanstack/react-router";
import { PLP_FAQ } from "@/lib/plp-faq";

export const Route = createFileRoute("/faq")({
  head: () => ({
    meta: [
      { title: "FAQ PakLoginPak — Komunitas MLBB Bapak-Bapak" },
      {
        name: "description",
        content:
          "Pertanyaan umum soal PakLoginPak: cara gabung, turnamen internal, app komunitas, dan vibe bapak-bapak.",
      },
      { property: "og:title", content: "FAQ PakLoginPak" },
      { property: "og:description", content: "Pertanyaan umum komunitas MLBB bapak-bapak PLP." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/og-image.png" },
    ],
  }),
  component: FaqPage,
});

function FaqPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-10">
        <header>
          <p className="eyebrow">FAQ</p>
          <h1 className="hero-display-md mt-1">Pertanyaan Umum</h1>
        </header>
        <div className="space-y-2">
          {PLP_FAQ.map((item) => (
            <details key={item.q} className="soft-card p-4">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                {item.q}
              </summary>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">{item.a}</p>
            </details>
          ))}
        </div>
        <Link to="/" className="soft-button-secondary inline-flex">
          Kembali ke Beranda
        </Link>
      </div>
    </main>
  );
}
