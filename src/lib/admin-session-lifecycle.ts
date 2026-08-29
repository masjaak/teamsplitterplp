import { useEffect, useState } from "react";
import { ADMIN_ACCESS_CHANGED_EVENT, getAdminToken } from "./admin-auth";

export function useAdminSessionLifecycle(): { token: string | null; revision: number } {
  const [snapshot, setSnapshot] = useState(() => ({
    token: typeof window === "undefined" ? null : getAdminToken(),
    revision: 0,
  }));

  useEffect(() => {
    let previousVisibility = document.visibilityState;
    const sync = (forceRevision = false) => {
      const token = getAdminToken();
      setSnapshot((current) => {
        if (!forceRevision && current.token === token) return current;
        return { token, revision: current.revision + 1 };
      });
    };
    const onVisibilityChange = () => {
      const nextVisibility = document.visibilityState;
      if (previousVisibility === "hidden" && nextVisibility === "visible") sync(true);
      previousVisibility = nextVisibility;
    };
    const onOnline = () => sync(true);
    const onFocus = () => sync(true);
    const onAccessChanged = () => sync(true);

    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onFocus);
    window.addEventListener(ADMIN_ACCESS_CHANGED_EVENT, onAccessChanged);
    document.addEventListener("visibilitychange", onVisibilityChange);
    sync();
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(ADMIN_ACCESS_CHANGED_EVENT, onAccessChanged);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return snapshot;
}
