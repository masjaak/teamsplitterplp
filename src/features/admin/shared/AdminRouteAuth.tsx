import { useEffect, useState } from "react";
import { getAdminToken } from "@/lib/admin-auth";

export function useAdminRouteUnlockState() {
  const [unlocked, setUnlocked] = useState<boolean | null>(null);

  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    recheck();
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);

  return { unlocked, unlock: () => setUnlocked(true) };
}

export function AdminSessionCheckingState({ pageTitle }: { pageTitle: string }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-6">
      <div className="soft-card p-5 sm:p-6">
        <p className="eyebrow">Admin</p>
        <h1 className="hero-display-sm mt-1">{pageTitle}</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">Lagi cek sesi admin…</p>
      </div>
    </div>
  );
}
