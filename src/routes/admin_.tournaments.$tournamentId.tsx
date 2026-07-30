import { createFileRoute } from "@tanstack/react-router";
import {
  TournamentDetailPage,
  type TournamentTab,
} from "@/features/admin/tournaments/TournamentDetailPage";

const TABS: TournamentTab[] = [
  "overview",
  "participants",
  "format",
  "matches",
  "settings",
  "activity",
];

export const Route = createFileRoute("/admin_/tournaments/$tournamentId")({
  validateSearch: (search: Record<string, unknown>): { tab: TournamentTab } => ({
    tab: TABS.includes(search.tab as TournamentTab) ? (search.tab as TournamentTab) : "overview",
  }),
  head: () => ({
    meta: [{ title: "Tournament Detail — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: TournamentDetailRoute,
});

function TournamentDetailRoute() {
  const { tournamentId } = Route.useParams();
  const { tab } = Route.useSearch();
  return <TournamentDetailPage tournamentId={tournamentId} tab={tab} />;
}
