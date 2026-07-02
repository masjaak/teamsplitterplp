import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";

export const Route = createFileRoute("/admin_/bracket-match")({
  head: () => ({ meta: [{ title: "Bracket Match — Admin" }] }),
  component: AdminBracketMatchRoute,
});

function AdminBracketMatchRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked)
    return <AdminLoginGate pageTitle="Bracket Match" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/bracket-match">
      <section className="soft-card p-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-frame)] text-[var(--ink)]">
            <Trophy className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[var(--ink)]">Pilih room dari Dashboard</h2>
            <p className="mt-1 max-w-2xl text-sm text-[var(--ink-secondary)]">
              Editor bracket butuh room aktif. Buka Dashboard, pilih room, lalu klik Bracket Match
              dari sidebar untuk masuk ke editor room tersebut.
            </p>
            <Link to="/admin" className="soft-button-primary mt-4 inline-flex">
              Ke Dashboard
            </Link>
          </div>
        </div>
      </section>
    </AdminShell>
  );
}
