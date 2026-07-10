export const PWA_LAUNCH_PATH = "/app-launch";
export const PWA_START_URL = `${PWA_LAUNCH_PATH}?source=pwa`;

type StandaloneLaunchState = {
  pathname: string;
  isStandaloneDisplay: boolean;
  iosStandalone: boolean;
};

/** Existing installations may still launch the URL they were installed from. */
export function getStandaloneRootLaunchTarget({
  pathname,
  isStandaloneDisplay,
  iosStandalone,
}: StandaloneLaunchState): string | null {
  if (pathname !== "/") return null;
  return isStandaloneDisplay || iosStandalone ? PWA_START_URL : null;
}

export function readStandaloneRootLaunchTarget(pathname: string): string | null {
  if (typeof window === "undefined") return null;

  const iosNavigator = window.navigator as Navigator & { standalone?: boolean };
  return getStandaloneRootLaunchTarget({
    pathname,
    isStandaloneDisplay: window.matchMedia("(display-mode: standalone)").matches,
    iosStandalone: iosNavigator.standalone === true,
  });
}
