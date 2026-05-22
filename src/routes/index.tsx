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
    <main className="mabar-bg flex min-h-[100dvh] items-center justify-center px-5 py-10">
      <div className="w-full max-w-[460px]">
        <header className="text-center">
          <p
            className="text-xs uppercase tracking-[0.18em] text-white/68"
            style={{ textShadow: "0 1px 8px rgba(0,0,0,0.35)" }}
          >
            Mobile Legends Community Tool
          </p>
          <h1
            className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl"
            style={{ textShadow: "0 2px 18px rgba(0,0,0,0.45)" }}
          >
            Pak Login Pak Team Splitter
          </h1>
          <p
            className="mt-3 text-sm leading-relaxed text-white/86 sm:text-base"
            style={{ textShadow: "0 1px 12px rgba(0,0,0,0.35)" }}
          >
            Split team mabar, atur mini league, input hasil match, dan share
            hasil ke WhatsApp.
          </p>
        </header>

        <div className="glass-card-strong mt-6 p-6 text-sm sm:p-7">
          <p
            className="text-base font-semibold"
            style={{ color: "var(--card-text)" }}
          >
            Masuk dari link room
          </p>
          <p
            className="mt-2 text-sm leading-relaxed"
            style={{ color: "var(--card-muted)" }}
          >
            Setiap mabar punya room sendiri biar data peserta tidak bercampur
            antar sesi. Admin bagikan link-nya di grup WhatsApp.
          </p>

          {active === undefined ? (
            <p
              className="mt-5 text-xs"
              style={{ color: "var(--card-muted)" }}
            >
              Memuat...
            </p>
          ) : active && active.status !== "Archived" ? (
            <div className="mt-5">
              <Link
                to="/room/$roomCode"
                params={{ roomCode: active.roomCode }}
                className="glass-cta"
              >
                Buka Room Aktif: {active.title}
              </Link>
              <p
                className="mt-3 text-center text-xs"
                style={{ color: "var(--card-muted)" }}
              >
                Match jam {active.matchTime} WIB · Form tutup{" "}
                {active.registrationDeadline} WIB
              </p>
            </div>
          ) : null}
        </div>

        <p
          className="mt-6 text-center text-xs text-white/68"
          style={{ textShadow: "0 1px 8px rgba(0,0,0,0.4)" }}
        >
          Pak Login Pak — komunitas mabar Mobile Legends.
        </p>
      </div>
    </main>
  );
}
