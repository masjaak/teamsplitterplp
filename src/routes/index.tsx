import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getLatestActiveRoom, type Room } from "@/lib/rooms";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pak Login Pak Team Splitter" },
      {
        name: "description",
        content:
          "Tool mabar Pak Login Pak untuk split team, atur mini league, input hasil match, dan copy pengumuman ke WhatsApp.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  const [active, setActive] = useState<Room | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await getLatestActiveRoom();
        if (!cancelled) setActive(r);
      } catch (e) {
        // Don't break the landing if Convex is misconfigured — just hide
        // the "open active room" button.
        console.error(e);
        if (!cancelled) setActive(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="page-shell flex items-center justify-center">
      <div className="page-frame w-full max-w-[480px]">
        <header className="text-center">
          <p className="eyebrow">Mobile Legends Community Tool</p>
          <h1 className="hero-display mt-3 text-4xl sm:text-5xl md:text-6xl">
            <span className="hero-display-line">Pak Login Pak</span>
            <span className="hero-display-line">Team Splitter</span>
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
            Split team mabar, atur mini league, input hasil match, dan share
            hasil ke WhatsApp.
          </p>
        </header>

        <div className="soft-card mt-6 text-sm">
          <p
            className="text-base font-semibold"
            style={{ color: "var(--ink)" }}
          >
            Masuk dari link room
          </p>
          <p
            className="mt-2 text-sm leading-relaxed"
            style={{ color: "var(--ink-secondary)" }}
          >
            Setiap mabar punya room sendiri biar data peserta tidak bercampur
            antar sesi. Admin bagikan link-nya di grup WhatsApp.
          </p>

          {active === undefined ? (
            <p
              className="mt-5 text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              Memuat...
            </p>
          ) : active && active.status !== "Archived" ? (
            <div className="mt-5">
              <Link
                to="/room/$roomCode"
                params={{ roomCode: active.roomCode }}
                className="soft-button-primary"
              >
                Buka Room Aktif: {active.title}
              </Link>
              <p
                className="mt-3 text-center text-xs"
                style={{ color: "var(--ink-muted)" }}
              >
                Match jam {active.matchTime} WIB · Form tutup{" "}
                {active.registrationDeadline} WIB
              </p>
            </div>
          ) : null}
        </div>

        <p className="mt-6 text-center text-xs text-[var(--ink-muted)]">
          Pak Login Pak — komunitas mabar Mobile Legends.
        </p>
      </div>
    </main>
  );
}
