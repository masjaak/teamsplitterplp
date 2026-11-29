import { useTournamentRosterActions } from "../participants/useTournamentRosterActions";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, Plus, Save } from "lucide-react";
import { ManualPlayerDialog } from "@/features/admin/players";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import { toCsv } from "@/lib/member-admin";
import { buildTournamentTeamExportCsv } from "@/lib/tournament-participant-export";
import { rowToRoom } from "@/lib/rooms";
import { syncTournamentParticipants } from "@/lib/tournaments";
import { TournamentParticipantList } from "../participants/TournamentParticipantList";
import { TournamentTeamReviewSection } from "../participants/TournamentTeamReviewSection";
import { TournamentSubstitutionPanel } from "../participants/TournamentSubstitutionPanel";
import {
  TournamentWaitlistSection,
  IndividualRosterLockSection,
} from "../participants/TournamentRegistrationSections";
import type { TournamentParticipantRow } from "../participants/types";
import type { TournamentData } from "../model/types";

export function TournamentParticipantsTab({ data }: { data: TournamentData }) {
  const participantMode = data.tournament.participantMode;
  const isV2 = data.tournament.registrationPolicy === "solo_v2";
  const hasGeneratedTeams =
    participantMode === "team" &&
    data.participants.some(
      (participant) => participant.sourceType === "team" && participant.status === "selected",
    );
  const teamReview = participantMode === "team" && hasGeneratedTeams;
  const canRegenerateTeams =
    teamReview &&
    ["draft", "registration_open", "registration_closed"].includes(data.tournament.status) &&
    data.tournament.rosterStatus !== "locked" &&
    data.matches.length === 0 &&
    !data.stages.some((stage) => ["ready", "active", "completed", "locked"].includes(stage.status));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [eligibility, setEligibility] = useState("all");
  const [saving, setSaving] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [selectionEdited, setSelectionEdited] = useState(false);
  const [expandedTeams, setExpandedTeams] = useState<Set<string>>(new Set());
  const {
    generationPreview,
    previewLoading,
    generateTeams,
    regenerateTeams,
    approveGeneration,
    swapPreviewPlayers,
    randomizePreviewTeams,
    handleLockRoster,
    promoteWaitlist,
    cancelGenerationPreview,
  } = useTournamentRosterActions({
    data,
    isV2,
    hasGeneratedTeams,
    canRegenerateTeams,
    setSaving,
  });

  useEffect(() => {
    const sourceIds = data.participants
      .filter((participant) => participant.status === "selected")
      .map((participant) =>
        participantMode === "individual" || !hasGeneratedTeams
          ? participant.sourcePlayerId
          : participant.sourceTeamName?.toLowerCase(),
      )
      .filter(Boolean) as string[];
    setSelected(new Set(sourceIds));
    setSelectionEdited(false);
  }, [data.participants, hasGeneratedTeams, participantMode]);

  useEffect(() => {
    if (hasGeneratedTeams) setEligibility("all");
    else if (participantMode === "team") setEligibility("all");
  }, [hasGeneratedTeams, participantMode]);

  const rows = useMemo<TournamentParticipantRow[]>(() => {
    if (participantMode === "team" && hasGeneratedTeams) {
      return data.teamCandidates
        .map((team) => {
          const roster = team.roster ?? [];
          return {
            key: (team.sourceTeamName ?? team.name).toLowerCase(),
            name: team.name,
            nickname: `${team.memberCount} member`,
            primaryRole: "—",
            secondaryRole: "—",
            rank: "—",
            registrationStatus: "Registered",
            eligible: team.status !== "invalid",
            sourceTeamName: team.sourceTeamName ?? team.name,
            memberCount: team.memberCount,
            readiness: team.readiness,
            logoSrc: team.logoSrc,
            seed: team.seed,
            roster,
          };
        })
        .filter((row) =>
          `${row.name} ${row.nickname} ${row.roster
            .map((member) => `${member.displayName} ${member.nickname}`)
            .join(" ")}`
            .toLowerCase()
            .includes(search.toLowerCase()),
        )
        .filter((row) => {
          if (eligibility === "complete" && row.readiness !== "complete") return false;
          if (eligibility === "incomplete" && row.readiness !== "incomplete") return false;
          if (eligibility === "eligible" && !row.eligible) return false;
          if (eligibility === "invalid" && row.eligible) return false;
          if (eligibility === "selected" && !selected.has(row.key)) return false;
          if (eligibility === "reserve" && selected.has(row.key)) return false;
          return true;
        });
    }
    return data.playerCandidates
      .map((player) => ({
        key: player._id,
        name: player.name,
        nickname: player.nickname,
        primaryRole: player.mainRole,
        secondaryRole: player.secondaryRole,
        rank: player.rank,
        registrationStatus: player.status,
        eligible:
          player.eligible ?? (player.isValid && !["Batal", "No-show"].includes(player.status)),
        sourcePlayerId: player._id,
        sourceTeamName: undefined,
        memberCount: undefined,
        readiness: undefined,
        logoSrc: undefined,
        seed: undefined,
        roster: [],
      }))
      .filter((row) => {
        if (!`${row.name} ${row.nickname}`.toLowerCase().includes(search.toLowerCase()))
          return false;
        if (eligibility === "eligible" && !row.eligible) return false;
        if (eligibility === "invalid" && row.eligible) return false;
        if (eligibility === "selected" && !selected.has(row.key)) return false;
        if (eligibility === "reserve" && selected.has(row.key)) return false;
        return true;
      });
  }, [
    data.playerCandidates,
    data.teamCandidates,
    eligibility,
    hasGeneratedTeams,
    participantMode,
    search,
    selected,
  ]);
  const participantBySource = new Map(
    data.participants.map((participant) => [
      participantMode === "individual" || !hasGeneratedTeams
        ? participant.sourcePlayerId
        : participant.sourceTeamName?.toLowerCase(),
      participant,
    ]),
  );
  const selectedTeamCount = data.teamCandidates.filter((team) => team.status === "selected").length;
  const waitlistRows = (data.waitlistCandidates ?? [])
    .slice()
    .sort(
      (a, b) =>
        (a.tournamentQueueOrder ?? Number.MAX_SAFE_INTEGER) -
        (b.tournamentQueueOrder ?? Number.MAX_SAFE_INTEGER),
    );
  const mainRegistrationCount = data.playerCandidates.filter(
    (player) =>
      player.tournamentRegistrationState === "main" && player.isValid && player.eligible !== false,
  ).length;
  const selectedIndividualCount = data.participants.filter(
    (participant) => participant.sourceType === "player" && participant.status === "selected",
  ).length;
  const persistedSelectionKeys = new Set(
    participantMode === "individual"
      ? data.participants
          .filter((participant) => participant.status === "selected" && participant.sourcePlayerId)
          .map((participant) => participant.sourcePlayerId as string)
      : data.teamCandidates
          .filter((team) => team.status === "selected")
          .map((team) => (team.sourceTeamName ?? team.name).toLowerCase()),
  );
  const selectionDirty =
    selectionEdited &&
    (selected.size !== persistedSelectionKeys.size ||
      [...selected].some((key) => !persistedSelectionKeys.has(key)));

  function toggle(key: string) {
    setSelectionEdited(true);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function save() {
    if (participantMode === "team" && !hasGeneratedTeams) return;
    setSaving(true);
    try {
      const entries =
        participantMode === "individual"
          ? data.playerCandidates.map((player) => ({
              sourcePlayerId: player._id,
              status: (!player.isValid ||
              player.eligible === false ||
              ["Batal", "No-show"].includes(player.status)
                ? "invalid"
                : selected.has(player._id)
                  ? "selected"
                  : "reserve") as "selected" | "reserve" | "invalid",
            }))
          : data.teamCandidates.map((team) => ({
              ...(team.participantId
                ? { tournamentParticipantId: team.participantId }
                : { sourceTeamName: team.sourceTeamName ?? team.name }),
              status: (selected.has((team.sourceTeamName ?? team.name).toLowerCase())
                ? "selected"
                : "reserve") as "selected" | "reserve",
            }));
      await syncTournamentParticipants(data.tournament._id, entries);
      setSelectionEdited(false);
      toast.success("Participant tournament disimpan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menyimpan participant."));
    } finally {
      setSaving(false);
    }
  }

  function exportRows() {
    const csv = teamReview
      ? buildTournamentTeamExportCsv(
          rows.map((row) => ({
            name: row.name,
            seed: participantBySource.get(row.key)?.seed ?? row.seed,
            readiness: row.readiness,
            selection: selected.has(row.key) ? "selected" : row.eligible ? "reserve" : "invalid",
            roster: row.roster,
          })),
          data.tournament.teamSize,
        )
      : toCsv(
          rows.map((row) => ({
            name: row.name,
            nickname: row.nickname,
            role: row.primaryRole,
            rank: row.rank,
            selection: selected.has(row.key) ? "selected" : "reserve",
          })),
          ["name", "nickname", "role", "rank", "selection"],
        );
    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${data.room.roomCode}-participants.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-semibold">
              {participantMode === "individual"
                ? "Player Participants"
                : teamReview
                  ? "Team Review"
                  : "Eligible Members"}
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              {teamReview
                ? `${data.teamReadiness?.selectedTeamCount ?? selectedTeamCount} Teams · ${data.teamReadiness?.assignedUniqueParticipantCount ?? 0} Participants Assigned`
                : participantMode === "individual"
                  ? `${selected.size} selected · ${Math.max(0, rows.length - selected.size)} reserve`
                  : `${rows.filter((row) => row.eligible).length} eligible member · team size ${data.tournament.teamSize}`}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            {participantMode === "individual" && !isV2 && (
              <Button variant="outline" onClick={() => setManualOpen(true)}>
                <Plus /> Manual Participant
              </Button>
            )}
            <Button variant="outline" onClick={exportRows}>
              <Download /> Export
            </Button>
            {selectionDirty ? (
              <Button onClick={save} disabled={saving}>
                <Save /> {saving ? "Menyimpan…" : "Simpan Participant"}
              </Button>
            ) : null}
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <div className="relative">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={teamReview ? "Cari team atau member" : "Cari player"}
              aria-label="Cari participant"
              className={search ? "pr-20" : undefined}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
              >
                Bersihkan
              </button>
            )}
          </div>
          <SoftSelect
            value={eligibility}
            onValueChange={setEligibility}
            ariaLabel="Filter participant"
          >
            <SoftSelectItem value="all">Semua</SoftSelectItem>
            {teamReview ? (
              <>
                <SoftSelectItem value="complete">Complete</SoftSelectItem>
                <SoftSelectItem value="incomplete">Incomplete</SoftSelectItem>
              </>
            ) : (
              <>
                <SoftSelectItem value="eligible">Eligible</SoftSelectItem>
                <SoftSelectItem value="invalid">Invalid</SoftSelectItem>
                <SoftSelectItem value="selected">Selected</SoftSelectItem>
                <SoftSelectItem value="reserve">Reserve</SoftSelectItem>
              </>
            )}
          </SoftSelect>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(participantMode === "individual" || hasGeneratedTeams) && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectionEdited(true);
                  setSelected(new Set(rows.filter((row) => row.eligible).map((row) => row.key)));
                }}
              >
                Pilih Eligible
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSelectionEdited(true);
                  setSelected(new Set());
                }}
              >
                Jadikan Reserve
              </Button>
            </>
          )}
        </div>
      </section>

      {isV2 && (
        <TournamentWaitlistSection
          rows={waitlistRows}
          mainCount={mainRegistrationCount}
          capacity={data.room.maxPlayers}
          tournamentStatus={data.tournament.status}
          rosterStatus={data.tournament.rosterStatus}
          saving={saving}
          onPromote={promoteWaitlist}
        />
      )}

      <TournamentParticipantList
        data={data}
        rows={rows}
        participantMode={participantMode}
        hasGeneratedTeams={hasGeneratedTeams}
        teamReview={teamReview}
        selected={selected}
        participantBySource={participantBySource}
        expandedTeams={expandedTeams}
        toggle={toggle}
        setExpandedTeams={setExpandedTeams}
      />

      {isV2 && participantMode === "individual" && (
        <IndividualRosterLockSection
          selectedCount={selectedIndividualCount}
          capacity={data.room.maxPlayers}
          rosterStatus={data.tournament.rosterStatus ?? "pending"}
          tournamentStatus={data.tournament.status}
          saving={saving}
          onLock={handleLockRoster}
        />
      )}

      <TournamentTeamReviewSection
        data={data}
        participantMode={participantMode}
        teamReview={teamReview}
        hasGeneratedTeams={hasGeneratedTeams}
        selectedTeamCount={selectedTeamCount}
        rows={rows}
        canRegenerateTeams={canRegenerateTeams}
        saving={saving}
        regenerateTeams={regenerateTeams}
        generateTeams={generateTeams}
        isV2={isV2}
        rosterStatus={data.tournament.rosterStatus ?? "pending"}
        generationPreview={generationPreview}
        previewLoading={previewLoading}
        approveGeneration={approveGeneration}
        cancelGenerationPreview={cancelGenerationPreview}
        onSwapPlayers={swapPreviewPlayers}
        onRandomize={() => void randomizePreviewTeams()}
        onLockRoster={handleLockRoster}
      />
      <TournamentSubstitutionPanel data={data} />

      {manualOpen && participantMode === "individual" && (
        <ManualPlayerDialog
          room={rowToRoom({
            ...data.room,
            _id: data.room._id,
          })}
          validCount={data.playerCandidates.filter((player) => player.isValid).length}
          onClose={() => setManualOpen(false)}
          onAdded={() => {
            setManualOpen(false);
            toast.success(
              "Player ditambahkan ke room. Pilih player tersebut setelah data ter-refresh.",
            );
          }}
        />
      )}
    </div>
  );
}
