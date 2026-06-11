import { createFileRoute } from "@tanstack/react-router";
import { Calendar } from "lucide-react";

export const Route = createFileRoute("/jadwal")({
  head: () => ({ meta: [{ title: "Jadwal Turney — Pak Login Pak" }] }),
  component: JadwalPage,
});

function JadwalPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <header className="mb-6">
          <p className="eyebrow">Tournament</p>
          <h1 className="hero-display-md mt-1">Jadwal Turney</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Lihat tournament yang lagi dibuka, jalan, atau bisa lu daftarin.
          </p>
        </header>

        <div className="soft-card flex flex-col items-center gap-4 p-10 text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-frame)] text-[var(--ink-muted)]">
            <Calendar className="h-7 w-7" aria-hidden />
          </div>
          <div>
            <p className="text-base font-semibold text-[var(--ink)]">
              Belum ada turney aktif
            </p>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Admin lagi nyiapin Season berikutnya. Lu bakal dapet
              notifikasi Pak pas turney baru dibuka.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
