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
    <main className="min-h-screen px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">
            Pak Login Pak Team Splitter
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Tool mabar untuk komunitas Mobile Legends. Split team, atur mini
            league, input hasil match, dan share hasil ke WhatsApp.
          </p>
        </header>

        <div className="rounded-xl border border-border bg-card p-5 text-sm">
          <p className="text-foreground">
            Masuk dari link room yang dibagikan admin di grup WhatsApp.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Setiap mabar punya room sendiri biar data peserta tidak bercampur
            antar sesi.
          </p>

          {active === undefined ? (
            <p className="mt-4 text-xs text-muted-foreground">Memuat...</p>
          ) : active && active.status !== "Archived" ? (
            <div className="mt-4">
              <Link
                to="/room/$roomCode"
                params={{ roomCode: active.roomCode }}
                className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
              >
                Buka Room Aktif: {active.title}
              </Link>
              <p className="mt-2 text-xs text-muted-foreground">
                Match jam {active.matchTime} WIB · Form tutup{" "}
                {active.registrationDeadline} WIB
              </p>
            </div>
          ) : null}
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Pak Login Pak — komunitas mabar Mobile Legends.
        </p>
      </div>
    </main>
  );
}
