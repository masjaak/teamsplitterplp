import { createFileRoute } from "@tanstack/react-router";
import { History as HistoryIcon } from "lucide-react";

export const Route = createFileRoute("/history")({
  head: () => ({ meta: [{ title: "History — Pak Login Pak" }] }),
  component: HistoryPage,
});

function HistoryPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <header className="mb-6">
          <p className="eyebrow">Riwayat</p>
          <h1 className="hero-display-md mt-1">History Match</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Tournament yang lu ikut, hasil match, MVP yang pernah lu
            raih.
          </p>
        </header>

        <div className="soft-card flex flex-col items-center gap-4 p-10 text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-frame)] text-[var(--ink-muted)]">
            <HistoryIcon className="h-7 w-7" aria-hidden />
          </div>
          <div>
            <p className="text-base font-semibold text-[var(--ink)]">
              Belum ada riwayat
            </p>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Setelah lu ikut turney pertama, hasilnya bakal nempel di
              sini permanen — record win/loss, MVP, achievement.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
