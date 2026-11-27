import { classifyHistoryPageResponse } from "@/lib/history-response";

export type LatestActivity =
  | { state: "loading" }
  | { state: "empty" }
  | { state: "error" }
  | { state: "ready"; line: string };

// One-line summary of the newest History item for Home's "Aktivitas Kamu" (Pen TQbmM).
export function summarizeLatestActivity(response: unknown): LatestActivity {
  const page = classifyHistoryPageResponse(response);
  if (page.state === "initial_loading") return { state: "loading" };
  if (page.state === "malformed") return { state: "error" };
  if (page.state === "genuine_empty") return { state: "empty" };

  const latest = page.data.items[0];
  if (latest.type === "tournament") {
    return { state: "ready", line: `Turnamen terakhir · ${latest.data.tournamentName}` };
  }
  const { roundLabel, scoreFor, scoreAgainst, opponentTeamName } = latest.data;
  const outcome =
    typeof scoreFor === "number" && typeof scoreAgainst === "number"
      ? `${scoreFor}–${scoreAgainst}`
      : `vs ${opponentTeamName}`;
  return { state: "ready", line: `Match terakhir · ${roundLabel} · ${outcome}` };
}
