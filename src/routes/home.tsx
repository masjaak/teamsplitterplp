// /home — signed-in member app home.
//
// The public landing owns `/`; this route restores the member Home tab
// without sending authenticated users back to the marketing page.

import { createFileRoute } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { useEffect } from "react";
import { HomeTab } from "@/components/HomeTab";
import {
  buildAnalyticsEventId,
  claimAnalyticsEvent,
  getAnalyticsSessionId,
} from "@/lib/analytics-dedupe";

export const Route = createFileRoute("/home")({
  head: () => ({ meta: [{ title: "Home — Pak Login Pak" }] }),
  component: HomeRoute,
});

function HomeRoute() {
  const { user, isLoaded } = useUser();
  const recordEvent = useMutation(anyApi.analytics.recordEvent);

  useEffect(() => {
    if (!isLoaded || !user || typeof window === "undefined") return;
    const eventId = buildAnalyticsEventId({
      eventType: "app_open",
      path: window.location.pathname,
      sessionId: getAnalyticsSessionId(window.sessionStorage),
    });
    if (!claimAnalyticsEvent(window.sessionStorage, eventId)) return;
    void recordEvent({
      eventType: "app_open",
      path: window.location.pathname,
      eventId,
    }).catch(() => {});
  }, [isLoaded, recordEvent, user]);

  return <HomeTab />;
}
