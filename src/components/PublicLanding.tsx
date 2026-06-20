// Phase 5 — public PLP landing (shown to SIGNED-OUT visitors at "/").
// Public-safe only: aggregate member counts, public tournament titles +
// champions, social links from community settings. No member PII.

import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { PLP_FAQ } from "@/lib/plp-faq";
import {
  Users,
  MapPin,
  Trophy,
  CalendarClock,
  Bell,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";

type Distribution = {
  totalMembers: number;
  totalClaimed: number;
  totalCities: number;
  totalProvinces: number;
};

type CommunitySettings = {
  sosmedLinks: Array<{ platform: string; username: string; url: string }>;
};

type Tournament = {
  id: string;
  title: string;
  status: string;
  champion: string | null;
  bracketStatus: string | null;
};

export function PublicLanding() {
  const dist = useQuery(anyApi.memberDirectory.getMemberDistributionFromDatabase, {}) as
    | Distribution
    | undefined;
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const tournaments = useQuery(anyApi.publicContent.publicTournamentList, {}) as
    | Tournament[]
    | undefined;

  const champions = (tournaments ?? []).filter((t) => t.champion).slice(0, 3);
  const sosmed = settings?.sosmedLinks ?? [];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "PakLoginPak",
        alternateName: "PLP",
        url: "https://pakloginpak.com",
        description: "Komunitas Mobile Legends bapak-bapak Indonesia.",
        ...(sosmed.length > 0 ? { sameAs: sosmed.map((s) => s.url) } : {}),
      },
      {
        "@type": "WebSite",
        name: "PakLoginPak",
        url: "https://pakloginpak.com",
      },
      {
        "@type": "FAQPage",
        mainEntity: PLP_FAQ.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };

  return (
    <main className="page-shell calm">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="page-frame mx-auto max-w-3xl space-y-14 py-10">
        {/* Hero */}
        <section className="text-center">
          <p className="eyebrow">PakLoginPak · Komunitas MLBB</p>
          <h1 className="hero-display-md mt-2 text-4xl sm:text-5xl">PakLoginPak</h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-[var(--ink-secondary)]">
            Komunitas Mobile Legends buat bapak-bapak yang masih sempat login setelah kerja.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link to="/sign-up" className="soft-button-primary">
              Gabung Komunitas
            </Link>
            <Link to="/sign-in" className="soft-button-secondary">
              Buka App PLP
            </Link>
            <Link to="/map" className="soft-button-secondary">
              Lihat Map Member
            </Link>
          </div>
        </section>

        {/* About */}
        <section className="soft-card p-6 sm:p-8">
          <p className="eyebrow">Apa itu PakLoginPak?</p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            PakLoginPak adalah komunitas Mobile Legends untuk bapak-bapak yang ingin mabar, ikut
            turnamen internal, dan tetap punya tempat main yang santai, rapi, dan positif. Ada
            jadwal mabar, turnamen dengan bracket, map sebaran member, dan app komunitas buat
            notifikasi dan profil.
          </p>
        </section>

        {/* Public-safe stats */}
        {dist && dist.totalMembers > 0 && (
          <section>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat icon={<Users className="h-4 w-4" />} label="Member" value={dist.totalMembers} />
              <Stat
                icon={<ShieldCheck className="h-4 w-4" />}
                label="Tersambung"
                value={dist.totalClaimed}
              />
              <Stat icon={<MapPin className="h-4 w-4" />} label="Kota" value={dist.totalCities} />
              <Stat label="Provinsi" value={dist.totalProvinces} />
            </div>
          </section>
        )}

        {/* Map preview */}
        <section className="soft-card flex items-center justify-between gap-4 p-6">
          <div>
            <p className="eyebrow">Map Penyebaran Member</p>
            <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">
              Bapak-bapak Land of Dawn dari berbagai kota
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Sebaran member PLP — aman, cuma angka, tanpa data pribadi.
            </p>
          </div>
          <Link to="/map" className="soft-button-secondary shrink-0 gap-1.5">
            Lihat Map <ChevronRight className="h-4 w-4" />
          </Link>
        </section>

        {/* Tournament highlight */}
        {champions.length > 0 && (
          <section>
            <div className="flex items-center justify-between">
              <div>
                <p className="eyebrow">Highlight Turnamen</p>
                <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">
                  Serius pas match, santai setelahnya
                </h2>
              </div>
              <Link to="/turnamen" className="soft-button-secondary gap-1.5 text-xs">
                Semua <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {champions.map((t) => (
                <div key={t.id} className="soft-card p-4">
                  <Trophy className="h-5 w-5 text-amber-500" />
                  <p className="mt-2 text-sm font-bold text-[var(--ink)]">{t.title}</p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">Juara: {t.champion}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* App features */}
        <section>
          <p className="eyebrow">Fitur App PLP</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Feature
              icon={<CalendarClock className="h-5 w-5" />}
              title="Jadwal Mabar"
              body="Atur dan lihat jadwal match komunitas."
            />
            <Feature
              icon={<Bell className="h-5 w-5" />}
              title="Notifikasi Turney"
              body="Update turnamen langsung ke HP lu."
            />
            <Feature
              icon={<MapPin className="h-5 w-5" />}
              title="Map Member"
              body="Lihat sebaran bapak-bapak se-Indonesia."
            />
          </div>
        </section>

        {/* How to join */}
        <section className="soft-card p-6 sm:p-8">
          <p className="eyebrow">Cara Gabung</p>
          <ol className="mt-3 space-y-2 text-sm text-[var(--ink-secondary)]">
            <li>1. Daftar akun PLP.</li>
            <li>2. Lengkapi profil mabar (nickname, role, rank).</li>
            <li>3. Ikut jadwal mabar & turnamen internal.</li>
          </ol>
          <Link to="/sign-up" className="soft-button-primary mt-4 inline-flex">
            Gabung Sekarang
          </Link>
        </section>

        {/* FAQ */}
        <section>
          <p className="eyebrow">FAQ</p>
          <div className="mt-3 space-y-2">
            {PLP_FAQ.map((item) => (
              <details key={item.q} className="soft-card p-4">
                <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
                  {item.q}
                </summary>
                <p className="mt-2 text-sm text-[var(--ink-secondary)]">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-[var(--line)] pt-6 text-center">
          <p className="text-sm font-bold text-[var(--ink)]">PakLoginPak</p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Komunitas Mobile Legends bapak-bapak Indonesia.
          </p>
          {sosmed.length > 0 && (
            <div className="mt-3 flex flex-wrap justify-center gap-3 text-xs">
              {sosmed.map((s) => (
                <a
                  key={s.platform}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--ink-secondary)] underline hover:text-[var(--ink)]"
                >
                  {s.platform}
                </a>
              ))}
            </div>
          )}
          <div className="mt-4 flex justify-center gap-2">
            <Link to="/about" className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]">
              Tentang
            </Link>
            <Link
              to="/turnamen"
              className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              Turnamen
            </Link>
            <Link to="/faq" className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]">
              FAQ
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}

function Stat({ icon, label, value }: { icon?: React.ReactNode; label: string; value: number }) {
  return (
    <div className="soft-card p-4 text-center">
      <div className="flex items-center justify-center gap-1.5 text-[var(--ink-muted)]">
        {icon}
        <p className="text-[10px] tracking-wider uppercase">{label}</p>
      </div>
      <p className="mt-1 text-2xl font-bold text-[var(--ink)]">{value}</p>
    </div>
  );
}

function Feature({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="soft-card p-4">
      <div className="text-[var(--ink)]">{icon}</div>
      <p className="mt-2 text-sm font-bold text-[var(--ink)]">{title}</p>
      <p className="mt-1 text-xs text-[var(--ink-secondary)]">{body}</p>
    </div>
  );
}
