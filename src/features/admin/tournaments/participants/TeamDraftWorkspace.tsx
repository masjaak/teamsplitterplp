import { useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { publishTeamDraft, saveTeamDraft } from "@/lib/tournaments";
import type { TournamentData } from "../model/types";
import type { TeamGenerationPreview } from "./team-generation-types";
import { TeamDraftBoard } from "./TeamDraftBoard";
import type { DraftTeam } from "./team-draft-ops";

/** Loads the eligible pool (server preview) and the saved draft, and wires save/publish. */
export function TeamDraftWorkspace({ data }: { data: TournamentData }) {
  const preview = useQuery(anyApi.tournaments.previewTeamGeneration, {
    adminToken: getAdminToken() ?? "",
    tournamentId: data.tournament._id,
    regenerate: data.tournament.rosterStatus === "review",
  }) as TeamGenerationPreview | undefined;
  const [busy, setBusy] = useState(false);
  if (!preview) return <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat pemain…</p>;

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Aksi team gagal."));
    } finally {
      setBusy(false);
    }
  }
  const save = (teams: DraftTeam[]) => saveTeamDraft(data.tournament._id, teams);

  return (
    <TeamDraftBoard
      preview={preview}
      teamSize={data.tournament.teamSize}
      initialTeams={data.tournament.teamDraft?.teams}
      busy={busy}
      onSave={(teams) => run(() => save(teams), "Draft tersimpan. Belum terlihat member.")}
      onPublish={(teams) =>
        run(async () => {
          await save(teams);
          await publishTeamDraft(data.tournament._id);
        }, "Team dipublikasikan ke member.")
      }
    />
  );
}
