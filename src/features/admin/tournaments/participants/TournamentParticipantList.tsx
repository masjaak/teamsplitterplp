import { Fragment, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { extractErrorMessage } from "@/lib/errors";
import { updatePlayer } from "@/lib/players";
import type { Participant, TeamRosterMember, TournamentData } from "../model/types";
import type { TournamentParticipantRow } from "./types";

export function TournamentParticipantList({
  data,
  rows,
  participantMode,
  hasGeneratedTeams,
  teamReview,
  selected,
  participantBySource,
  expandedTeams,
  toggle,
  setExpandedTeams,
}: {
  data: TournamentData;
  rows: TournamentParticipantRow[];
  participantMode: "individual" | "team";
  hasGeneratedTeams: boolean;
  teamReview: boolean;
  selected: Set<string>;
  participantBySource: Map<string | undefined, Participant>;
  expandedTeams: Set<string>;
  toggle: (key: string) => void;
  setExpandedTeams: Dispatch<SetStateAction<Set<string>>>;
}) {
  return (
    <section
      id={teamReview ? "team-review-list" : undefined}
      className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]"
    >
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="border-b border-[var(--line)] bg-[var(--surface-frame)] text-xs text-[var(--ink-muted)]">
            <tr>
              {(participantMode === "team" && hasGeneratedTeams
                ? ["", "Logo", "Team", "Members", "Readiness", "Selection", "Seed", "Action"]
                : [
                    "",
                    "Name",
                    "Nickname",
                    "Primary Role",
                    "Secondary Role",
                    "Rank",
                    "Registration",
                    "Eligibility",
                    "Selection",
                    "Seed",
                    "Action",
                  ]
              ).map((heading) => (
                <th key={heading} className="px-3 py-3 font-semibold">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const saved = participantBySource.get(row.key);
              const isExpanded = expandedTeams.has(row.key);
              return (
                <Fragment key={row.key}>
                  <tr className="border-b border-[var(--line)] last:border-0">
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(row.key)}
                        onChange={() => toggle(row.key)}
                        disabled={
                          !row.eligible || (participantMode === "team" && !hasGeneratedTeams)
                        }
                        aria-label={`Pilih ${row.nickname}`}
                        className="h-4 w-4"
                      />
                    </td>
                    {participantMode === "team" && hasGeneratedTeams ? (
                      <>
                        <td className="px-3 py-3">
                          {row.logoSrc ? (
                            <img
                              src={row.logoSrc}
                              alt={`Logo ${row.name}`}
                              className="h-10 w-10 shrink-0 rounded-lg object-contain"
                            />
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="break-words px-3 py-3 font-semibold">{row.name}</td>
                        <td className="px-3 py-3">
                          {row.memberCount ?? 0}/{data.tournament.teamSize}
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant={row.readiness === "complete" ? "default" : "destructive"}>
                            {row.readiness === "complete" ? "Ready" : "Belum Lengkap"}
                          </Badge>
                        </td>
                        <td className="px-3 py-3">
                          {selected.has(row.key)
                            ? "Selected"
                            : row.eligible
                              ? "Reserve"
                              : "Invalid"}
                        </td>
                        <td className="px-3 py-3">{saved?.seed ?? row.seed ?? "—"}</td>
                        <td className="px-3 py-3">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-expanded={isExpanded}
                            aria-controls={`roster-${row.key.replaceAll(" ", "-")}`}
                            onClick={() =>
                              setExpandedTeams((current) => {
                                const next = new Set(current);
                                if (next.has(row.key)) next.delete(row.key);
                                else next.add(row.key);
                                return next;
                              })
                            }
                          >
                            <ChevronRight
                              className={`transition-transform ${isExpanded ? "rotate-90" : ""}`}
                            />
                            {isExpanded ? "Tutup" : "Roster"}
                          </Button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-3">{row.name}</td>
                        <td className="px-3 py-3 font-semibold">{row.nickname}</td>
                        <td className="px-3 py-3">{row.primaryRole}</td>
                        <td className="px-3 py-3">{row.secondaryRole}</td>
                        <td className="px-3 py-3">{row.rank}</td>
                        <td className="px-3 py-3">{row.registrationStatus}</td>
                        <td className="px-3 py-3">{row.eligible ? "Valid" : "Invalid"}</td>
                        <td className="px-3 py-3">
                          {selected.has(row.key)
                            ? "Selected"
                            : row.eligible
                              ? "Reserve"
                              : "Invalid"}
                        </td>
                        <td className="px-3 py-3">{saved?.seed ?? "—"}</td>
                        <td className="px-3 py-3">
                          {"sourcePlayerId" in row && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                try {
                                  await updatePlayer(row.sourcePlayerId!, {
                                    is_valid: !row.eligible,
                                  });
                                } catch (error) {
                                  toast.error(extractErrorMessage(error, "Gagal update validity."));
                                }
                              }}
                            >
                              {row.eligible ? "Mark Invalid" : "Mark Valid"}
                            </Button>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                  {teamReview && isExpanded && (
                    <tr>
                      <td colSpan={8} className="bg-[var(--surface-frame)] px-6 py-4">
                        <TeamRoster
                          id={`roster-${row.key.replaceAll(" ", "-")}`}
                          roster={row.roster}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 p-3 lg:hidden">
        {rows.map((row) => {
          const isExpanded = expandedTeams.has(row.key);
          const rosterId = `mobile-roster-${row.key.replaceAll(" ", "-")}`;
          return (
            <div key={row.key} className="rounded-xl border border-[var(--line)] p-4">
              <div className="flex min-w-0 gap-3">
                <input
                  type="checkbox"
                  checked={selected.has(row.key)}
                  onChange={() => toggle(row.key)}
                  disabled={!row.eligible || (participantMode === "team" && !hasGeneratedTeams)}
                  aria-label={`Pilih ${row.nickname}`}
                  className="mt-1 h-4 w-4 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  {participantMode === "team" && hasGeneratedTeams && row.logoSrc && (
                    <img
                      src={row.logoSrc}
                      alt={`Logo ${row.name}`}
                      className="mb-2 h-10 w-10 shrink-0 rounded-lg object-contain"
                    />
                  )}
                  <span className="block break-words font-semibold">
                    {participantMode === "team" && hasGeneratedTeams ? row.name : row.nickname}
                  </span>
                  <span className="mt-1 block text-xs text-[var(--ink-muted)]">
                    {participantMode === "team" && hasGeneratedTeams
                      ? `${row.memberCount ?? 0}/${data.tournament.teamSize} member · ${row.readiness === "complete" ? "Ready" : "Belum Lengkap"}`
                      : `${row.name} · ${row.primaryRole} · ${row.rank}`}
                  </span>
                  <span className="mt-2 block text-xs">
                    {row.eligible ? (selected.has(row.key) ? "Selected" : "Reserve") : "Invalid"}
                  </span>
                </div>
                {teamReview && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-expanded={isExpanded}
                    aria-controls={rosterId}
                    onClick={() =>
                      setExpandedTeams((current) => {
                        const next = new Set(current);
                        if (next.has(row.key)) next.delete(row.key);
                        else next.add(row.key);
                        return next;
                      })
                    }
                  >
                    <ChevronRight
                      className={`transition-transform ${isExpanded ? "rotate-90" : ""}`}
                    />
                    <span className="sr-only">{isExpanded ? "Tutup" : "Buka"} roster</span>
                  </Button>
                )}
              </div>
              {teamReview && isExpanded && (
                <div id={rosterId} className="mt-4 border-t border-[var(--line)] pt-4">
                  <TeamRoster roster={row.roster} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function TeamRoster({ id, roster }: { id?: string; roster: TeamRosterMember[] }) {
  return (
    <div id={id}>
      {roster.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted)]">Roster member belum tersedia.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {roster.map((member, index) => (
            <li
              key={`${member.displayName}-${index}`}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm"
            >
              <span className="font-semibold">{member.displayName}</span>
              {member.nickname && member.nickname !== member.displayName
                ? ` (${member.nickname})`
                : ""}
              <span className="mt-1 block text-[var(--ink-muted)]">
                Role tim: {member.assignedRole ?? "Belum tersedia"}
                {member.fallbackUsed ? " · fallback role input" : ""}
              </span>
              <span className="block text-xs text-[var(--ink-muted)]">
                Main: {member.primaryRole || "—"} · Secondary: {member.secondaryRole || "—"} · Rank:{" "}
                {member.rank || "—"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
