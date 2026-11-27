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
import { DEFAULT_ROOM_FILTER_TAB, ROOM_FILTER_TABS, type RoomFilterTab } from "@/lib/room-filter";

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

// Rooms overview — Pen htbUd (1440) … Bz2Zv (320): intro → status filter
// (tabs ≥768, select below) → count → featured docket + standard rows → guidance.
function JadwalPage() {
  const [tab, setTab] = useState<RoomFilterTab>(DEFAULT_ROOM_FILTER_TAB);
  const tabAutoPicked = useRef(false);

  return (
    <main className="plp-m-page plp-m-rooms">
      <section className="plp-m-intro">
        <h1 className="plp-m-page-title">Pilih room, atur waktu.</h1>
        <p className="plp-m-body-secondary">
          Jadwal mabar dan turnamen komunitas, dalam satu tempat.
        </p>
      </section>

      <div role="tablist" aria-label="Filter room" className="plp-m-room-tabs">
        {ROOM_FILTER_TABS.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <label className="plp-m-room-select">
        <span>Status room</span>
        <select value={tab} onChange={(e) => setTab(e.target.value as RoomFilterTab)}>
          {ROOM_FILTER_TABS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>

      <RouteErrorBoundary
        fallback={(retry) => (
          <section className="plp-m-feedback plp-m-feedback--error" role="alert">
            <p className="plp-m-feedback-title">Daftar Room belum berhasil dimuat.</p>
            <p className="plp-m-body-secondary">Periksa koneksi lalu coba lagi.</p>
            <button
              type="button"
              onClick={retry}
              className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
            >
              Coba Lagi
            </button>
          </section>
        )}
      >
        <JadwalRoomList tab={tab} setTab={setTab} tabAutoPicked={tabAutoPicked} />
      </RouteErrorBoundary>

      <section className="plp-m-intro plp-m-room-guidance">
        <p className="plp-m-subheading">Satu room, satu sesi.</p>
        <p className="plp-m-body-secondary">
          Buka detail untuk melihat jadwal lengkap, status pendaftaran, roster, dan bracket.
        </p>
      </section>
    </main>
  );
}
