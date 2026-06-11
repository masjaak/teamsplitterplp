import { createFileRoute } from "@tanstack/react-router";
import { MapPin } from "lucide-react";

export const Route = createFileRoute("/map")({
  head: () => ({ meta: [{ title: "Map Komunitas — Pak Login Pak" }] }),
  component: MapPage,
});

function MapPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <header className="mb-6">
          <p className="eyebrow">Komunitas</p>
          <h1 className="hero-display-md mt-1">Map Komunitas</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Sebaran member Pak Login Pak se-Indonesia.
          </p>
        </header>

        <div className="soft-card flex flex-col items-center gap-4 p-10 text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-frame)] text-[var(--ink-muted)]">
            <MapPin className="h-7 w-7" aria-hidden />
          </div>
          <div>
            <p className="text-base font-semibold text-[var(--ink)]">
              Map siap menyusul
            </p>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Setelah Phase 6, lu bisa liat sebaran member di sini —
              kota, provinsi, jumlah anggota per region.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
