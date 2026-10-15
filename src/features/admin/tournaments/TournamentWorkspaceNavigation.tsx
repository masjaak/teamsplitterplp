import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export type TournamentTab =
  "overview" | "participants" | "format" | "matches" | "settings" | "activity";

type WorkspaceKey = "overview" | "participants" | "format" | "settings" | "matches";

const WORKSPACES: Array<{ key: WorkspaceKey; label: string; tab?: TournamentTab }> = [
  { key: "overview", label: "Ringkasan", tab: "overview" },
  { key: "participants", label: "Peserta & waiting list", tab: "participants" },
  { key: "format", label: "Format", tab: "format" },
  { key: "settings", label: "Lifecycle & riwayat", tab: "settings" },
  { key: "matches", label: "Bracket Match" },
];

export function TournamentWorkspaceNavigation({
  tournamentId,
  currentTab,
}: {
  tournamentId: string;
  currentTab: TournamentTab;
}) {
  const activeKey: WorkspaceKey = currentTab === "activity" ? "settings" : currentTab;

  return (
    <nav aria-label="Navigasi workspace event" data-ui-role="tournament-workspaces">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {WORKSPACES.map((workspace) => {
          const active = activeKey === workspace.key;
          return (
            <Button
              key={workspace.key}
              asChild
              size="sm"
              variant={active ? "default" : "outline"}
              aria-current={active ? "page" : undefined}
              data-ui-state={active ? "active" : "default"}
              className="w-full justify-start"
            >
              {workspace.tab ? (
                <Link
                  to="/admin/tournaments/$tournamentId"
                  params={{ tournamentId }}
                  search={{ tab: workspace.tab }}
                >
                  {workspace.label}
                </Link>
              ) : (
                <Link to="/admin/bracket-match">{workspace.label}</Link>
              )}
            </Button>
          );
        })}
      </div>
    </nav>
  );
}
