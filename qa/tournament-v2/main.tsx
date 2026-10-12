import React from "react";
import { createRoot } from "react-dom/client";
import { TournamentListPage } from "../../src/features/admin/tournaments/TournamentListPage";
import { TournamentNewPage } from "../../src/features/admin/tournaments/TournamentNewPage";
import { TournamentDetailPage } from "../../src/features/admin/tournaments/TournamentDetailPage";
import type { TournamentTab } from "../../src/features/admin/tournaments/TournamentDetailPage";
import { BracketMatchContent } from "../../src/features/admin/bracket/BracketMatchSection";
import { BracketMatchRoutePage } from "../../src/features/admin/bracket/BracketMatchRoutePage";
import { fixtureDataForState } from "./fixture-data";
import "../../src/styles.css";
const params = new URLSearchParams(location.search);
const scene = params.get("scene") ?? "list";
const fixtureData = fixtureDataForState(params.get("state") ?? "ongoing");
const tabs: TournamentTab[] = [
  "overview",
  "participants",
  "format",
  "matches",
  "settings",
  "activity",
];
const requestedTab = params.get("tab");
const tab = tabs.find((candidate) => candidate === requestedTab) ?? "overview";
sessionStorage.setItem(
  "plp-admin-session-v1",
  JSON.stringify({
    token: "isolated-fixture-session-token",
    expiresAt: Date.parse("2030-01-01T00:00:00Z"),
  }),
);
export function App() {
  if (scene === "wizard") return <TournamentNewPage />;
  if (scene === "detail") return <TournamentDetailPage tournamentId="fixture-cup" tab={tab} />;
  if (scene === "bracket")
    return (
      <BracketMatchRoutePage>
        <BracketMatchContent />
      </BracketMatchRoutePage>
    );
  return <TournamentListPage />;
}
createRoot(document.getElementById("root")!).render(<App />);
