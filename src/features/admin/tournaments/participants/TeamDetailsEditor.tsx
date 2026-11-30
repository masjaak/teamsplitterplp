import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import { updateTeamDetails } from "@/lib/tournaments";
import type { TournamentData } from "../model/types";

/** Rename teams and pick captains while the roster is in review (frozen once published). */
export function TeamDetailsEditor({ data }: { data: TournamentData }) {
  const teams = data.teamCandidates.filter(
    (team) => team.participantId && team.status === "selected",
  );
  if (teams.length === 0) return null;
  return (
    <section aria-label="Nama team dan kapten" className="mt-5 space-y-2">
      <h3 className="font-semibold">Nama team & kapten</h3>
      <p className="text-xs text-[var(--ink-muted)]">
        Bisa diubah sampai team dipublikasikan (roster dikunci).
      </p>
      <div className="grid gap-2 lg:grid-cols-2">
        {teams.map((team) => (
          <TeamDetailsRow
            key={team.participantId}
            tournamentId={data.tournament._id}
            participantId={team.participantId!}
            name={team.name}
            roster={team.roster ?? []}
            captainPlayerId={
              data.participants.find((p) => p._id === team.participantId)?.captainPlayerId
            }
          />
        ))}
      </div>
    </section>
  );
}

function TeamDetailsRow(props: {
  tournamentId: string;
  participantId: string;
  name: string;
  roster: Array<{ playerId?: string; nickname: string; displayName: string }>;
  captainPlayerId?: string;
}) {
  const [name, setName] = useState(props.name);
  const [captain, setCaptain] = useState(props.captainPlayerId ?? "");
  const [busy, setBusy] = useState(false);
  const dirty = name.trim() !== props.name || captain !== (props.captainPlayerId ?? "");

  async function save() {
    setBusy(true);
    try {
      await updateTeamDetails({
        tournamentId: props.tournamentId,
        participantId: props.participantId,
        ...(name.trim() !== props.name ? { displayName: name } : {}),
        ...(captain && captain !== props.captainPlayerId ? { captainPlayerId: captain } : {}),
      });
      toast.success("Team diperbarui.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal memperbarui team."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2 rounded-xl border border-[var(--line)] p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label className="space-y-1 text-xs font-medium">
        <span>Nama team</span>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          className="soft-input"
        />
      </label>
      <label className="space-y-1 text-xs font-medium">
        <span>Kapten</span>
        <SoftSelect
          value={captain || undefined}
          onValueChange={setCaptain}
          placeholder="Pilih kapten"
        >
          {props.roster
            .filter((member) => member.playerId)
            .map((member) => (
              <SoftSelectItem key={member.playerId} value={member.playerId!}>
                {member.nickname || member.displayName}
              </SoftSelectItem>
            ))}
        </SoftSelect>
      </label>
      <Button variant="outline" onClick={() => void save()} disabled={!dirty || busy}>
        {busy ? "Menyimpan…" : "Simpan"}
      </Button>
    </div>
  );
}
