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

export const Route = createFileRoute("/home")({
  head: () => ({ meta: [{ title: "Home — Pak Login Pak" }] }),
  component: HomeRoute,
});

function HomeRoute() {
  const { user, isLoaded } = useUser();
  const recordEvent = useMutation(anyApi.analytics.recordEvent);

  useEffect(() => {
    if (!isLoaded || !user || typeof window === "undefined") return;
    void recordEvent({
      eventType: "app_open",
      path: window.location.pathname,
      clerkUserId: user.id,
    }).catch(() => {});
  }, [isLoaded, recordEvent, user]);

  return <HomeTab />;
}
