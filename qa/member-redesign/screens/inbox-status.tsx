import { Route as InboxRoute } from "@/routes/inbox";
import { Route as InboxDetailRoute } from "@/routes/inbox_.$notificationId";
import {
  InternalNavigationErrorScreen,
  MemberVerificationStateScreen,
} from "@/components/root/MemberAccessScreens";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import type { Screen } from "../main";

const InboxPage = InboxRoute.options.component!;
const InboxDetailPage = InboxDetailRoute.options.component!;

function Throw(): never {
  throw new Error("fixture render failure");
}

const status = (s: Parameters<typeof MemberVerificationStateScreen>[0]["status"]) => () => (
  <MemberVerificationStateScreen
    status={s}
    profile={{ rejectedReason: s === "rejected" ? "Data domisili belum sesuai." : null }}
  />
);

export const screens: Screen[] = [
  { path: "/inbox", component: InboxPage, states: ["verified", "empty", "loading", "error"] },
  {
    path: "/inbox_/$notificationId",
    url: "/inbox_/notif_fixture_0001",
    label: "/inbox/$notificationId",
    component: InboxDetailPage,
    states: ["verified", "expired", "empty", "loading", "error"],
  },
  { path: "/__status/pending", component: status("pending_review"), bare: true },
  { path: "/__status/needs-update", component: status("needs_update"), bare: true },
  { path: "/__status/rejected", component: status("rejected"), bare: true },
  { path: "/__status/banned", component: status("banned"), bare: true },
  {
    path: "/__status/nav-error",
    component: () => <InternalNavigationErrorScreen onRetry={() => {}} />,
    bare: true,
  },
  {
    path: "/__status/route-error",
    label: "Member route error fallback",
    component: () => (
      <RouteErrorBoundary label="Halaman Room">
        <Throw />
      </RouteErrorBoundary>
    ),
  },
];
