import type { ReactNode } from "react";

export function AdminEmptyCard({ children }: { children: ReactNode }) {
  return (
    <div className="mb-6 soft-card border-dashed p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export function AdminRoomLoadingCard() {
  return (
    <div className="mt-4 soft-card p-4">
      <div className="space-y-3">
        <div className="h-3 w-44 animate-pulse rounded bg-[var(--surface-frame)]" />
        <div className="h-3 w-72 animate-pulse rounded bg-[var(--surface-frame)]" />
        <div className="h-3 w-52 animate-pulse rounded bg-[var(--surface-frame)]" />
      </div>
    </div>
  );
}
