import { useEffect, useState } from "react";
import { getRuntimeClient } from "@/lib/convex";
import type { RuntimeStatus } from "@/lib/plp-runtime-client";

export function RuntimeConnectionBanner() {
  const runtime = getRuntimeClient();
  const statusRuntime =
    runtime &&
    "runtimeStatus" in runtime &&
    "subscribeToRuntimeStatus" in runtime &&
    "retryConnection" in runtime
      ? runtime
      : null;
  const [status, setStatus] = useState<RuntimeStatus>(statusRuntime?.runtimeStatus() ?? "healthy");

  useEffect(() => {
    if (!statusRuntime) return;
    return statusRuntime.subscribeToRuntimeStatus(setStatus);
  }, [statusRuntime]);

  if (!statusRuntime || status === "healthy") return null;

  return (
    <aside
      role="status"
      aria-live="polite"
      // Above the full-screen loading and splash overlays (z-60/70): that is exactly when a failing
      // connection must be visible, otherwise the member only sees an endless loading screen.
      className="relative z-[80] border-b border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--ink-secondary)]"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <p>
          {status === "quota_blocked"
            ? "Layanan database membatasi koneksi. Data terbaru belum dimuat."
            : "Koneksi database sedang terganggu. Data terbaru belum dimuat."}
        </p>
        <button
          type="button"
          className="rounded-md border border-[var(--line)] px-3 py-1.5 font-medium text-[var(--ink)]"
          onClick={() => void statusRuntime.retryConnection()}
        >
          Coba sambungkan lagi
        </button>
      </div>
    </aside>
  );
}
