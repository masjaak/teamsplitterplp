import { useEffect } from "react";
import { useAuth } from "@clerk/tanstack-react-start";
import {
  buildAnalyticsEventId,
  claimAnalyticsEvent,
  getAnalyticsSessionId,
} from "@/lib/analytics-dedupe";
import {
  recordSupabaseDevAnalyticsEvent,
  type PublicAnalyticsEvent,
  type SupabaseDevAnalyticsEnv,
} from "@/lib/plp-supabase-analytics-events";

export function useSupabaseAnalyticsEvent(
  enabled: boolean,
  env: SupabaseDevAnalyticsEnv,
  eventType: PublicAnalyticsEvent["eventType"],
  shouldRecord = true,
) {
  const { getToken } = useAuth();

  useEffect(() => {
    if (!enabled || !shouldRecord || typeof window === "undefined") return;
    const sessionId = getAnalyticsSessionId(window.sessionStorage);
    const eventId = buildAnalyticsEventId({
      eventType,
      path: window.location.pathname,
      sessionId,
    });
    if (!claimAnalyticsEvent(window.sessionStorage, eventId)) return;
    void getToken()
      .then((accessToken) =>
        recordSupabaseDevAnalyticsEvent(
          env,
          {
            eventType,
            path: window.location.pathname,
            referrer: document.referrer || undefined,
            anonymousSessionId: sessionId,
            eventId,
          },
          accessToken,
        ),
      )
      .catch(() => {});
  }, [enabled, env, eventType, getToken, shouldRecord]);
}
