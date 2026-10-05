import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsAdminPage } from "@/features/admin/analytics/AnalyticsAdminPage";

export const Route = createFileRoute("/admin_/distribution")({
  head: () => ({ meta: [{ title: "Community Analytics — Admin" }] }),
  component: AdminDistributionRoute,
});

function AdminDistributionRoute() {
  return <AnalyticsAdminPage pageTitle="Community Analytics" />;
}

export { CommunityAnalytics } from "@/features/admin/analytics/CommunityAnalytics";
