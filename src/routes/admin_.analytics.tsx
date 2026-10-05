import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsAdminPage } from "@/features/admin/analytics/AnalyticsAdminPage";

export const Route = createFileRoute("/admin_/analytics")({
  head: () => ({ meta: [{ title: "Analytics — Admin" }] }),
  component: AdminAnalyticsRoute,
});

function AdminAnalyticsRoute() {
  return <AnalyticsAdminPage pageTitle="Analytics" />;
}
