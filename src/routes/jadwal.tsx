// /jadwal — Tournament list. Moved here from the root index page so
// the Home tab can host community content (intro + sosmed + champion
// showcase). Members reach this list via the "Jadwal" bottom-nav tab
// or via the "Buka Jadwal" CTA on Home.
//
// Behaviour matches the previous Landing exactly: list rooms, filter
// tabs, smart default, status derivation. This is a public read route
// and must not wait for the global portal/profile/auth gate.

import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { JadwalRoomList } from "@/features/room/JadwalRoomList";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import {
  DEFAULT_ROOM_FILTER_TAB,
  ROOM_FILTER_TABS,
  type RoomFilterTab,
} from "@/lib/room-filter";

export const Route = createFileRoute("/jadwal")({
  head: () => ({
    meta: [
      { title: "Jadwal Turney — Pak Login Pak" },
      {
        name: "description",
        content:
          "Daftar tournament mabar Pak Login Pak. Pilih room buat split team, lihat bracket, atau cek progres mini league.",
      },
    ],
  }),
  component: JadwalPage,
});

function JadwalPage() {
  const [tab, setTab] = useState<RoomFilterTab>(DEFAULT_ROOM_FILTER_TAB);
  const tabAutoPicked = useRef(false);

  return (
    <main className="page-shell calm schedule-v2">
      <div className="page-frame schedule-v2-frame mx-auto max-w-[1240px] py-6">
        <header className="schedule-v2-intro mb-8">
          <div>
            <p className="eyebrow">Tournament / live board</p>
            <h1 className="hero-display-md mt-1">Jadwal Turney</h1>
          </div>
          <p className="max-w-xl text-sm text-[var(--ink-secondary)]">
            Pilih room mabar di bawah. Tiap mabar punya room sendiri biar data peserta gak bercampur
            antar sesi.
          </p>
        </header>

        <section className="schedule-v2-board">
          <div className="schedule-v2-board-heading">
            <div>
              <p className="eyebrow">Ruang bermain</p>
              <h2 className="text-xl font-semibold text-[var(--ink)]">Room Mabar</h2>
            </div>
            <span className="schedule-v2-board-note">Pilih satu room untuk melihat detail</span>
          </div>
          <div
            role="tablist"
            aria-label="Filter room"
            className="mt-3 flex gap-2 overflow-x-auto pb-1"
          >
            {ROOM_FILTER_TABS.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={tab === item}
                onClick={() => setTab(item)}
                className={
                  "inline-flex min-h-10 shrink-0 items-center rounded-full border px-3 py-2 text-xs font-semibold transition-colors " +
                  (tab === item
                    ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]"
                    : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--ink-muted)]")
                }
              >
                {item}
              </button>
            ))}
          </div>

          <RouteErrorBoundary
            fallback={(retry) => (
              <div className="soft-card-empty mt-5 text-sm">
                <p className="font-semibold text-[var(--ink)]">
                  Daftar Room belum berhasil dimuat.
                </p>
                <p className="mt-1 text-[var(--ink-secondary)]">Periksa koneksi lalu coba lagi.</p>
                <button
                  type="button"
                  onClick={retry}
                  className="soft-button-secondary mt-3 text-xs"
                >
                  Coba Lagi
                </button>
              </div>
            )}
          >
            <JadwalRoomList tab={tab} setTab={setTab} tabAutoPicked={tabAutoPicked} />
          </RouteErrorBoundary>
        </section>
      </div>
    </main>
  );
}
