import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { extractErrorMessage } from "@/lib/errors";
import { formatKillDiff } from "@/lib/kill-diff";
import { saveTournamentKillRecap } from "@/lib/tournaments";

type Team = { participantId: string; displayName: string; group?: string };
type RecapEntry = {
  group: string;
  revision: number;
  rows: Array<{ participantId: string; killsFor: number; killsAgainst: number }>;
};
type Draft = Record<string, { killsFor: string; killsAgainst: string }>;

const parseKills = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : null);

/** One form for the official per-group Kill Diff recap; each group saves atomically. */
export function KillRecapDialog({
  stageId,
  teams,
  recap,
}: {
  stageId: string;
  teams: Team[];
  recap: RecapEntry[] | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busyGroup, setBusyGroup] = useState<string | null>(null);
  const groups = [...new Set(teams.map((team) => team.group ?? "A"))].sort();
  const entryOf = (group: string) => recap?.find((entry) => entry.group === group);

  function openForm() {
    const stored: Draft = {};
    for (const entry of recap ?? []) {
      for (const row of entry.rows) {
        stored[row.participantId] = {
          killsFor: String(row.killsFor),
          killsAgainst: String(row.killsAgainst),
        };
      }
    }
    setDraft(stored);
    setErrors({});
    setOpen(true);
  }

  async function saveGroup(group: string) {
    const groupTeams = teams.filter((team) => (team.group ?? "A") === group);
    const rows = groupTeams.map((team) => ({
      participantId: team.participantId,
      killsFor: parseKills(draft[team.participantId]?.killsFor ?? ""),
      killsAgainst: parseKills(draft[team.participantId]?.killsAgainst ?? ""),
    }));
    const fail = (message: string) => setErrors((current) => ({ ...current, [group]: message }));
    if (rows.some((row) => row.killsFor === null || row.killsAgainst === null)) {
      return fail(
        `Isi Kill Untuk dan Kill Lawan untuk semua tim Grup ${group} (bilangan bulat 0 atau lebih).`,
      );
    }
    const totalFor = rows.reduce((sum, row) => sum + row.killsFor!, 0);
    const totalAgainst = rows.reduce((sum, row) => sum + row.killsAgainst!, 0);
    if (totalFor !== totalAgainst) {
      return fail(
        `Total Kill Untuk (${totalFor}) harus sama dengan total Kill Lawan (${totalAgainst}) di Grup ${group}.`,
      );
    }
    setBusyGroup(group);
    fail("");
    try {
      await saveTournamentKillRecap({
        stageId,
        group,
        rows: rows as Array<{ participantId: string; killsFor: number; killsAgainst: number }>,
        expectedRevision: entryOf(group)?.revision ?? 0,
      });
      toast.success(`Rekap Kill Diff Grup ${group} disimpan.`);
    } catch (cause) {
      fail(extractErrorMessage(cause, "Gagal menyimpan rekap Kill Diff."));
    } finally {
      setBusyGroup(null);
    }
  }

  const setValue = (id: string, field: "killsFor" | "killsAgainst", value: string) =>
    setDraft((current) => ({
      ...current,
      [id]: { ...(current[id] ?? { killsFor: "", killsAgainst: "" }), [field]: value },
    }));

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={openForm}>
        {recap?.length ? "Edit Kill Diff" : "Isi Kill Diff"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Rekap Kill Diff</DialogTitle>
            <DialogDescription>
              Kill Diff = Kill Untuk − Kill Lawan. Simpan tiap grup setelah semua tim terisi; skor
              BO1 tidak berubah.
            </DialogDescription>
          </DialogHeader>
          {groups.map((group) => (
            <fieldset
              key={group}
              aria-label={`Grup ${group}`}
              className="space-y-2 rounded-lg border border-[var(--line)] p-3"
            >
              <legend className="px-1 text-sm font-semibold">Grup {group}</legend>
              <div className="hidden grid-cols-[minmax(0,1fr)_88px_88px_64px] gap-2 text-xs text-[var(--ink-muted)] sm:grid">
                <span>Tim</span>
                <span>Kill Untuk</span>
                <span>Kill Lawan</span>
                <span>Kill Diff</span>
              </div>
              {teams
                .filter((team) => (team.group ?? "A") === group)
                .map((team) => {
                  const row = draft[team.participantId];
                  const killsFor = parseKills(row?.killsFor ?? "");
                  const killsAgainst = parseKills(row?.killsAgainst ?? "");
                  return (
                    <div
                      key={team.participantId}
                      className="grid grid-cols-[minmax(0,1fr)_72px_72px_56px] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_88px_88px_64px]"
                    >
                      <span className="truncate text-sm font-medium">{team.displayName}</span>
                      <Input
                        inputMode="numeric"
                        aria-label={`Kill Untuk ${team.displayName}`}
                        value={row?.killsFor ?? ""}
                        onChange={(event) =>
                          setValue(team.participantId, "killsFor", event.target.value)
                        }
                      />
                      <Input
                        inputMode="numeric"
                        aria-label={`Kill Lawan ${team.displayName}`}
                        value={row?.killsAgainst ?? ""}
                        onChange={(event) =>
                          setValue(team.participantId, "killsAgainst", event.target.value)
                        }
                      />
                      <span className="text-right text-sm font-semibold tabular-nums">
                        {killsFor === null || killsAgainst === null
                          ? "—"
                          : formatKillDiff(killsFor - killsAgainst)}
                      </span>
                    </div>
                  );
                })}
              {errors[group] && (
                <p role="alert" className="text-sm text-[var(--destructive)]">
                  {errors[group]}
                </p>
              )}
              <Button
                type="button"
                size="sm"
                disabled={busyGroup !== null}
                onClick={() => void saveGroup(group)}
              >
                {busyGroup === group ? "Menyimpan…" : `Simpan Grup ${group}`}
              </Button>
            </fieldset>
          ))}
        </DialogContent>
      </Dialog>
    </>
  );
}
