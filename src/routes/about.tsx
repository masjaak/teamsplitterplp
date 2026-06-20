// /about — public PakLoginPak identity page.
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "Tentang PakLoginPak — Komunitas MLBB Bapak-Bapak" },
      {
        name: "description",
        content:
          "PakLoginPak adalah komunitas Mobile Legends untuk bapak-bapak: mabar santai, turnamen internal, map member, dan app komunitas.",
      },
      { property: "og:title", content: "Tentang PakLoginPak" },
      { property: "og:description", content: "Komunitas Mobile Legends bapak-bapak Indonesia." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/og-image.png" },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-10">
        <header>
          <p className="eyebrow">Tentang</p>
          <h1 className="hero-display-md mt-1">Tentang PakLoginPak</h1>
        </header>
        <section className="soft-card p-6 sm:p-8">
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            PakLoginPak adalah komunitas Mobile Legends untuk bapak-bapak yang ingin mabar, ikut
            turnamen internal, dan tetap punya tempat main yang santai, rapi, dan positif.
          </p>
          <ul className="mt-4 space-y-1.5 text-sm text-[var(--ink-secondary)]">
            <li>• Mabar bareng komunitas</li>
            <li>• Turnamen internal dengan bracket & juara</li>
            <li>• Map sebaran member se-Indonesia</li>
            <li>• App / PWA buat jadwal & notifikasi turney</li>
            <li>• Vibe bapak-bapak: santai tapi tetap rapi</li>
          </ul>
        </section>
        <div className="flex flex-wrap gap-2">
          <Link to="/" className="soft-button-secondary">
            Kembali ke Beranda
          </Link>
          <Link to="/sign-up" className="soft-button-primary">
            Gabung Komunitas
          </Link>
        </div>
      </div>
    </main>
  );
}
