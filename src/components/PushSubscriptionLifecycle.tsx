import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  getNotificationPermission,
  runManagedPushSubscriptionSync,
  type PushSubscriptionSyncResult,
  type SubscribeResult,
} from "@/lib/push-subscription";

type PushLifecycleValue = {
  state: PushSubscriptionSyncResult["state"] | "signed_out" | "checking";
  currentDeviceEndpoint: string | null;
  permission: NotificationPermission | "unsupported";
  reconcileCurrentDevice: (requestPermission?: boolean) => Promise<PushSubscriptionSyncResult>;
};

const PushLifecycleContext = createContext<PushLifecycleValue | null>(null);

export function PushSubscriptionLifecycle({ children }: { children: ReactNode }) {
  const { user, isLoaded } = useUser();
  const config = useQuery(anyApi.push.getVapidConfig, {}) as
    | { publicKey: string; vapidKeyVersion: string }
    | null
    | undefined;
  const subscribePush = useMutation(anyApi.push.subscribePush);
  const [state, setState] = useState<PushLifecycleValue["state"]>("checking");
  const [currentDeviceEndpoint, setCurrentDeviceEndpoint] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    "unsupported",
  );

  const saveSubscription = useCallback(
    async (subscription: SubscribeResult) => {
      const response = await subscribePush({
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh,
        auth: subscription.auth,
        expirationTime: subscription.expirationTime,
        deviceLabel: subscription.deviceLabel,
        platform: subscription.platform,
        environment: subscription.environment,
        replacedEndpoint: subscription.replacedEndpoint,
      });
      if (!response?.ok) throw new Error("Push subscription save failed.");
    },
    [subscribePush],
  );

  const runReconciliation = useCallback(
    async (trigger: "auto" | "manual", requestPermission = false) => {
      if (!isLoaded || !user || !config) {
        return {
          state: "syncFailed",
          subscription: null,
          diagnostics: null,
          message: "Sesi atau konfigurasi push belum siap.",
        } satisfies PushSubscriptionSyncResult;
      }
      const result = await runManagedPushSubscriptionSync({
        vapidPublicKey: config.publicKey,
        coordinatorKey: `${user.id}:${config.vapidKeyVersion}`,
        trigger,
        requestPermission,
        timeoutMs: trigger === "manual" ? 15_000 : 10_000,
        saveSubscription,
      });
      setPermission(getNotificationPermission());
      setState(result.state);
      if (result.subscription?.endpoint) {
        setCurrentDeviceEndpoint(result.subscription.endpoint);
      }
      return result;
    },
    [config, isLoaded, saveSubscription, user],
  );

  useEffect(() => {
    setPermission(getNotificationPermission());
    setCurrentDeviceEndpoint(null);
    if (!isLoaded || !user) {
      setState("signed_out");
      return;
    }
    if (!config || getNotificationPermission() !== "granted") return;
    void runReconciliation("auto");
  }, [config, isLoaded, runReconciliation, user]);

  useEffect(() => {
    if (typeof window === "undefined" || !user || !config) return;
    const reconcileIfGranted = () => {
      if (getNotificationPermission() === "granted") void runReconciliation("auto");
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") reconcileIfGranted();
    };
    window.addEventListener("online", reconcileIfGranted);
    window.addEventListener("focus", reconcileIfGranted);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("controllerchange", reconcileIfGranted);
    return () => {
      window.removeEventListener("online", reconcileIfGranted);
      window.removeEventListener("focus", reconcileIfGranted);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("controllerchange", reconcileIfGranted);
    };
  }, [config, runReconciliation, user]);

  const value = useMemo<PushLifecycleValue>(
    () => ({
      state,
      currentDeviceEndpoint,
      permission,
      reconcileCurrentDevice: (requestPermission = false) =>
        runReconciliation("manual", requestPermission),
    }),
    [currentDeviceEndpoint, permission, runReconciliation, state],
  );

  return <PushLifecycleContext.Provider value={value}>{children}</PushLifecycleContext.Provider>;
}

export function usePushSubscriptionLifecycle() {
  return useContext(PushLifecycleContext);
}
