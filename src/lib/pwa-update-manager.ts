const SW_RELOAD_FLAG = "plp_sw_reloaded_for_update";
let activeRegistration: ServiceWorkerRegistration | null = null;

function logSwUpdate(event: string, details: Record<string, unknown> = {}) {
  console.info(`[pwa] ${event}`, details);
}

function readReloadGuard(): boolean {
  try {
    return window.sessionStorage.getItem(SW_RELOAD_FLAG) === "1";
  } catch {
    return false;
  }
}

function writeReloadGuard(): void {
  try {
    window.sessionStorage.setItem(SW_RELOAD_FLAG, "1");
  } catch {
    // Storage failure should not block the app.
  }
}

function clearReloadGuard(): void {
  try {
    window.sessionStorage.removeItem(SW_RELOAD_FLAG);
  } catch {
    // Storage failure should not block the app.
  }
}

export function shouldReloadForPwaUpdate({
  alreadyReloaded,
  hasWaitingWorker,
}: {
  alreadyReloaded: boolean;
  hasWaitingWorker: boolean;
}) {
  return hasWaitingWorker && !alreadyReloaded;
}

async function applyWaitingServiceWorker(
  registration: ServiceWorkerRegistration,
  skipReload: boolean,
) {
  const waiting = registration.waiting;
  if (!waiting) return;
  if (
    !shouldReloadForPwaUpdate({
      alreadyReloaded: skipReload || readReloadGuard(),
      hasWaitingWorker: true,
    })
  ) {
    logSwUpdate("sw_reloaded", { waitingStillPresent: true });
    clearReloadGuard();
    return;
  }

  logSwUpdate("sw_update_found", { waiting: true });
  writeReloadGuard();

  await new Promise<void>((resolve) => {
    let resolved = false;
    const timeout = window.setTimeout(() => {
      if (resolved) return;
      resolved = true;
      resolve();
    }, 4000);

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        if (resolved) return;
        resolved = true;
        window.clearTimeout(timeout);
        logSwUpdate("sw_controller_changed");
        resolve();
      },
      { once: true },
    );

    waiting.postMessage("SKIP_WAITING");
    logSwUpdate("sw_skip_waiting_sent");
  });

  logSwUpdate("sw_reloaded");
  window.location.reload();
}

function watchInstallingServiceWorker(registration: ServiceWorkerRegistration) {
  const installing = registration.installing;
  if (!installing) return;

  installing.addEventListener("statechange", () => {
    if (installing.state === "installed" && navigator.serviceWorker.controller) {
      void applyWaitingServiceWorker(registration, false);
    }
  });
}

async function checkForServiceWorkerUpdate(
  registration: ServiceWorkerRegistration,
  skipReload: boolean,
) {
  try {
    await registration.update();
  } catch {
    // Non-fatal: the app still works online if update check fails.
  }
  await applyWaitingServiceWorker(registration, skipReload);
}

export function registerPlpServiceWorker() {
  if (typeof window === "undefined") return;
  if (!("serviceWorker" in navigator)) return;
  if (import.meta.env.DEV) return;

  let registration: ServiceWorkerRegistration | null = null;
  const skipReloadThisBoot = readReloadGuard();
  if (skipReloadThisBoot) clearReloadGuard();

  const register = async () => {
    try {
      registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      activeRegistration = registration;
      registration.addEventListener("updatefound", () => {
        if (!registration) return;
        watchInstallingServiceWorker(registration);
      });
      await checkForServiceWorkerUpdate(registration, skipReloadThisBoot);
    } catch {
      // Registration failure is non-fatal; app still works without offline cache.
    }
  };

  const onVisible = () => {
    if (document.visibilityState !== "visible" || !registration) return;
    void checkForServiceWorkerUpdate(registration, skipReloadThisBoot);
  };

  if (document.readyState === "complete") void register();
  else window.addEventListener("load", register, { once: true });
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    window.removeEventListener("load", register);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/**
 * Narrow recovery hook for a backend-declared client contract upgrade.
 * It reuses the existing one-reload guard and leaves sessions/storage intact.
 */
export async function requestPwaUpdateForRegistration(): Promise<boolean> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return false;
  const registration = activeRegistration ?? (await navigator.serviceWorker.getRegistration("/"));
  if (!registration) return false;
  activeRegistration = registration;
  await checkForServiceWorkerUpdate(registration, false);
  return true;
}
