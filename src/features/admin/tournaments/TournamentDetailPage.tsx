import { Link } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { toast } from "sonner";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Clipboard,
  Download,
  MoreHorizontal,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { ManualPlayerDialog } from "@/features/admin/players/ManualPlayerDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { toCsv } from "@/lib/member-admin";
import { canRequestStagePreview } from "@/lib/tournament-format";
import { buildTournamentTeamExportCsv } from "@/lib/tournament-participant-export";
import { updatePlayer } from "@/lib/players";
import { closeRegistration, openRegistration, rowToRoom } from "@/lib/rooms";
import {
  isoToLocalInput,
  localInputToIso,
  epochToLocalInput,
  localInputToEpoch,
  formatEpochSchedule,
} from "@/lib/match-schedule";
import {
  applyTournamentStage,
  confirmTournamentAdvancement,
  correctTournamentMatchResult,
  deleteTournamentRoom,
  generateTournamentTeams,
  previewTournamentAdvancement,
  previewTournamentRoomDelete,
  previewTournamentStage,
  publishTournamentStage,
  saveTournamentFormat,
  setTournamentMatchSchedule,
  startTournamentStage,
  syncTournamentParticipants,
  transitionTournament,
  updateTournamentGroupAssignments,
  updateTournamentSettings,
  updateTournamentMatchResult,
  getTournamentHealth,
  repairTournamentStage,
} from "@/lib/tournaments";
import {
  TournamentRecoveryPanel,
  type HealthIssue,
  type RepairReport,
} from "./TournamentRecoveryPanel";

export type TournamentTab =
  | "overview"
  | "participants"
  | "format"
  | "matches"
  | "settings"
  | "activity";

type Participant = {
  _id: string;
  sourceType?: "player" | "team";
  sourcePlayerId?: string;
  sourceTeamName?: string;
  rosterPlayerIds?: string[];
  displayName: string;
  status: "selected" | "reserve" | "invalid";
  seed?: number;
  group?: string;
  qualifyingRank?: number;
  sourceProfileId?: string;
  profileUsername?: string;
  avatarUrl?: string;
  identityStatus?: string;
  nameSource?: string;
};

type TeamRosterMember = {
  displayName: string;
  nickname: string;
  primaryRole: string;
  secondaryRole: string;
  rank: string;
};

type Stage = {
  _id: string;
  order: number;
  type: "round_robin" | "single_elimination" | "double_elimination";
  name: string;
  status: string;
  participantIds?: string[];
  groupAssignmentSource?: "auto" | "admin";
  config: {
    groupCount: number;
    bestOf: number;
    pointsWin: number;
    pointsLoss: number;
    advancement?: {
      mode: "overall" | "per_group";
      topN: number;
      finalStageSize?: number;
    };
    seedingMethod?: string;
    thirdPlace?: boolean;
    finalBestOf?: number;
    balanced?: boolean;
    maxTeamsPerGroup?: number;
  };
};

type TournamentMatch = {
  _id: string;
  stageId: string;
  matchKey: string;
  group?: string;
  bracketSection?: string;
  round: number;
  matchNumber: number;
  participantAId?: string;
  participantBId?: string;
  scoreA?: number;
  scoreB?: number;
  winnerParticipantId?: string;
  status: "scheduled" | "finished" | "bye";
  bestOf: number;
  scheduledAt?: number;
  scoreCapability: {
    canEditScore: boolean;
    canCorrectScore: boolean;
    reason?: string;
    matchState: string;
    tournamentState: string;
    stageState: string;
  };
};

type TournamentData = {
  tournament: {
    _id: string;
    name: string;
    participantMode: "individual" | "team";
    teamSize: number;
    formatPreset: string;
    status: string;
    activeStageId?: string;
    revision: number;
  };
  room: {
    _id: string;
    roomCode: string;
    title: string;
    status: string;
    maxPlayers: number;
    registrationDeadline: string;
    registrationDeadlineAt?: string;
    matchTime: string;
    matchAt?: string;
    timezoneLabel?: string;
    closedMessage: string;
    createdAt: number;
    updatedAt: number;
  };
  participants: Participant[];
  stages: Stage[];
  matches: TournamentMatch[];
  standings: Array<{
    stageId: string;
    participantId: string;
    displayName: string;
    group?: string;
    played: number;
    wins: number;
    losses: number;
    points: number;
    scoreDiff: number;
    rank: number;
  }>;
  activity: Array<{
    _id: string;
    actorLabel: string;
    action: string;
    targetType?: string;
    before?: string;
    after?: string;
    createdAt: number;
  }>;
  playerCandidates: Array<{
    _id: string;
    name: string;
    nickname: string;
    mainRole: string;
    secondaryRole: string;
    rank: string;
    status: string;
    isValid: boolean;
    eligible?: boolean;
  }>;
  teamCandidates: Array<{
    participantId?: string;
    name: string;
    sourceTeamName?: string;
    memberCount: number;
    roster?: TeamRosterMember[];
    readiness?: "complete" | "incomplete";
    status?: "selected" | "reserve" | "invalid";
    seed?: number;
    nameSource?: string;
    logoSrc?: string;
  }>;
  registration: {
    state: "open" | "closed";
    reason?: string;
    autoCloseAt?: string;
    openedAt?: number;
    closedAt?: number;
  };
  startReadiness: {
    canStart: boolean;
    blockers: string[];
    warnings: string[];
    tournamentState: string;
    firstStageState: string;
    activeRevision?: number;
    participantCount: number;
    matchCount: number;
    playableMatchCount: number;
    requiresConfirmation: boolean;
  };
  teamReadiness?: {
    canGenerateBracket: boolean;
    blockers: string[];
    warnings: string[];
    selectedTeamIds: string[];
    selectedTeamCount: number;
    requiredTeamSize: number;
    expectedCompleteTeamCount: number;
    completeTeamCount: number;
    incompleteTeamCount: number;
    eligibleParticipantCount: number;
    assignedUniqueParticipantCount: number;
    unassignedEligibleCount: number;
    rosterMemberTotal: number;
    missingMemberSlots: number;
    duplicateAssignmentCount: number;
    duplicateIdentityCount: number;
    rosterFingerprint: string;
    unassignedMembers?: TeamRosterMember[];
  };
};

const TABS: Array<{ key: TournamentTab; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "participants", label: "Participants" },
  { key: "format", label: "Format & Bracket" },
  { key: "matches", label: "Matches" },
  { key: "settings", label: "Settings" },
  { key: "activity", label: "Activity" },
];

const PRESETS = [
  ["single_elimination", "Single Elimination"],
  ["double_elimination", "Double Elimination"],
  ["round_robin", "Round Robin"],
  ["round_robin_to_single", "Round Robin → Single Elimination"],
  ["round_robin_to_double", "Round Robin → Double Elimination"],
  ["group_to_single", "Group Stage → Single Elimination"],
  ["group_to_double", "Group Stage → Double Elimination"],
  ["custom", "Custom Stages"],
] as const;

const label = (value: string) =>
  value
    .replaceAll("_to_", " → ")
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

function groupName(index: number): string {
  let value = index + 1;
  let result = "";
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
}

export function TournamentDetailPage({
  tournamentId,
  tab,
}: {
  tournamentId: string;
  tab: TournamentTab;
}) {
  const [adminToken, setAdminToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : getAdminToken(),
  );
  useEffect(() => {
    const sync = () => setAdminToken(getAdminToken());
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);
  if (!adminToken) {
    return (
      <AdminLoginGate
        pageTitle="Tournament Management"
        onUnlock={() => setAdminToken(getAdminToken())}
      />
    );
  }
  return (
    <RouteErrorBoundary
      fallback={(retry) => (
        <AdminShell currentPath="/admin/tournaments">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center">
            <p className="font-semibold">Detail tournament belum dapat dimuat.</p>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">
              Data tournament tetap aman. Coba muat ulang bagian ini.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button onClick={retry}>Coba Lagi</Button>
              <Button asChild variant="outline">
                <Link to="/admin/tournaments">Kembali ke Tournament Management</Link>
              </Button>
            </div>
          </div>
        </AdminShell>
      )}
    >
      <AdminCapabilityGate capability="tournament_management">
        <TournamentDetailContent adminToken={adminToken} tournamentId={tournamentId} tab={tab} />
      </AdminCapabilityGate>
    </RouteErrorBoundary>
  );
}

function TournamentDetailContent({
  adminToken,
  tournamentId,
  tab,
}: {
  adminToken: string;
  tournamentId: string;
  tab: TournamentTab;
}) {
  const data = useQuery(api.tournaments.getAdmin, {
    adminToken,
    tournamentId: tournamentId as Id<"tournaments">,
  }) as TournamentData | undefined;
  if (!data) {
    return (
      <AdminShell currentPath="/admin/tournaments">
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-muted)]">
          Memuat tournament…
        </p>
      </AdminShell>
    );
  }
  return (
    <AdminShell
      currentPath="/admin/tournaments"
      title={data.tournament.name}
      subtitle={`Room ${data.room.roomCode} · ${data.room.title}`}
    >
      <div className="space-y-5">
        <nav aria-label="Breadcrumb" className="text-sm text-[var(--ink-muted)]">
          <Link to="/admin/tournaments" className="hover:text-[var(--ink)]">
            Tournament Management
          </Link>{" "}
          / {data.tournament.name}
        </nav>
        <TournamentHeader data={data} />
        <nav
          aria-label="Tournament detail"
          data-ui-role="tournament-detail-tabs"
          className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1"
        >
          <div className="flex min-w-max gap-1">
            {TABS.map((item) => (
              <Button
                key={item.key}
                asChild
                variant={tab === item.key ? "default" : "ghost"}
                aria-current={tab === item.key ? "page" : undefined}
                data-ui-state={tab === item.key ? "active" : "default"}
                className="shrink-0"
              >
                <Link
                  to="/admin/tournaments/$tournamentId"
                  params={{ tournamentId }}
                  search={{ tab: item.key }}
                >
                  {item.label}
                </Link>
              </Button>
            ))}
          </div>
        </nav>

        {tab === "overview" && <OverviewTab data={data} />}
        {tab === "participants" && <ParticipantsTab data={data} />}
        {tab === "format" && <FormatTab data={data} adminToken={adminToken} />}
        {tab === "matches" && <MatchesTab data={data} />}
        {tab === "settings" && <SettingsTab data={data} adminToken={adminToken} />}
        {tab === "activity" && <ActivityTab data={data} adminToken={adminToken} />}
      </div>
    </AdminShell>
  );
}

function TournamentHeader({ data }: { data: TournamentData }) {
  const selected = data.participants.filter(
    (participant) => participant.status === "selected",
  ).length;
  const action = nextLifecycleAction(data);
  const [busy, setBusy] = useState(false);

  async function runAction() {
    if (!action) return;
    setBusy(true);
    try {
      const confirmed =
        action.event !== "start" ||
        !data.startReadiness.requiresConfirmation ||
        window.confirm(data.startReadiness.warnings[0]);
      if (!confirmed) return;
      await transitionTournament(
        data.tournament._id,
        action.event,
        action.event === "start" && data.startReadiness.requiresConfirmation,
      );
      toast.success(action.success);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mengubah status tournament."));
    } finally {
      setBusy(false);
    }
  }

  async function toggleRegistration() {
    setBusy(true);
    try {
      if (data.registration.state === "open") {
        await closeRegistration(data.room._id);
        toast.success("Registration ditutup. Bracket tetap dapat diedit.");
      } else {
        await openRegistration(data.room._id);
        toast.success("Registration dibuka.");
      }
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mengubah registration."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <header className="sticky top-[94px] z-20 rounded-2xl border border-[var(--line)] bg-[var(--surface)]/95 p-4 shadow-sm backdrop-blur sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{label(data.tournament.status)}</Badge>
            <Badge variant="outline">Registration {data.registration.state}</Badge>
            <span className="text-xs text-[var(--ink-muted)]">
              {selected} {data.tournament.participantMode === "individual" ? "player" : "team"}
            </span>
          </div>
          <p className="mt-2 truncate text-sm text-[var(--ink-muted)]">
            {label(data.tournament.formatPreset)} · team size {data.tournament.teamSize}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Button asChild variant="outline">
            <Link to="/admin/tournaments/rooms" search={{ room: data.room.roomCode }}>
              Kelola Room Pendaftaran
            </Link>
          </Button>
          <Button
            variant={action ? "outline" : "default"}
            onClick={toggleRegistration}
            disabled={busy}
          >
            {data.registration.state === "open" ? "Tutup Registration" : "Buka Registration"}
          </Button>
          {action && (
            <Button
              onClick={runAction}
              disabled={busy || (action.event === "start" && !data.startReadiness.canStart)}
              className="flex-1 sm:flex-none"
            >
              {busy ? "Memproses…" : action.label}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="border border-transparent hover:border-[var(--line-strong)]"
                aria-label="Aksi tournament lainnya"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void copyLink(`/room/${data.room.roomCode}`)}>
                Salin link registration
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void copyLink(`/tournament/${data.tournament._id}`)}>
                Salin link tournament
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link
                  to="/admin/tournaments/$tournamentId"
                  params={{ tournamentId: data.tournament._id }}
                  search={{ tab: "settings" }}
                >
                  Settings
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {data.registration.state === "closed" && data.registration.reason === "deadline" && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Perbarui deadline sebelum membuka kembali registration agar tidak langsung auto-close.
        </p>
      )}
      {data.tournament.status === "ready" && !data.startReadiness.canStart && (
        <p className="mt-3 text-xs text-destructive">{data.startReadiness.blockers[0]}</p>
      )}
    </header>
  );
}

function nextLifecycleAction(data: TournamentData) {
  const status = data.tournament.status;
  if (
    status === "registration_closed" ||
    (status === "draft" && data.stages[0]?.status === "ready")
  ) {
    return { event: "mark_ready", label: "Tandai Ready", success: "Tournament siap dimulai." };
  }
  if (status === "ready") {
    return { event: "start", label: "Mulai Tournament", success: "Tournament dimulai." };
  }
  if (
    status === "ongoing" &&
    data.stages.length > 0 &&
    data.stages.every((stage) => ["completed", "locked"].includes(stage.status))
  ) {
    return { event: "complete", label: "Selesaikan Tournament", success: "Tournament selesai." };
  }
  return null;
}

function OverviewTab({ data }: { data: TournamentData }) {
  const selected = data.participants.filter(
    (participant) => participant.status === "selected",
  ).length;
  const finished = data.matches.filter(
    (match) => match.status === "finished" || match.status === "bye",
  ).length;
  const current =
    data.stages.find((stage) => stage._id === data.tournament.activeStageId) ?? data.stages[0];
  const health =
    data.tournament.status === "ready"
      ? [
          ...data.startReadiness.blockers.map((label) => ({ label, tab: "format" as const })),
          ...data.startReadiness.warnings.map((label) => ({ label, tab: "overview" as const })),
        ]
      : [];
  const cards = [
    [
      "Registration",
      `${data.registration.state}${data.registration.reason ? ` (${data.registration.reason})` : ""}`,
    ],
    [
      data.tournament.participantMode === "team" ? "Selected teams" : "Selected participants",
      data.tournament.participantMode === "team"
        ? `${selected} team`
        : `${selected} / ${data.room.maxPlayers}`,
    ],
    ["Deadline", data.room.registrationDeadlineAt ?? data.room.registrationDeadline],
    ["Event", data.room.matchAt ?? `${data.room.matchTime} ${data.room.timezoneLabel ?? "WIB"}`],
    ["Mode", data.tournament.participantMode],
    ["Current Stage", current?.name ?? "Belum ada"],
    ["Match Progress", `${finished} / ${data.matches.length}`],
  ];
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map(([title, value]) => (
          <div
            key={title}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
          >
            <p className="text-xs text-[var(--ink-muted)]">{title}</p>
            <p className="mt-2 break-words font-semibold capitalize">{value}</p>
          </div>
        ))}
      </section>
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4" />
          <h2 className="font-semibold">Tournament Health</h2>
        </div>
        {health.length === 0 ? (
          <p className="mt-3 text-sm text-emerald-700">
            Tidak ada critical blocker yang terdeteksi.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {health.map((item) => (
              <li key={item.label}>
                <Link
                  to="/admin/tournaments/$tournamentId"
                  params={{ tournamentId: data.tournament._id }}
                  search={{ tab: item.tab }}
                  className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                >
                  {item.label} <ChevronRight className="h-4 w-4" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {data.teamReadiness && (
        <section className="col-span-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Team Readiness</h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {data.teamReadiness.eligibleParticipantCount} eligible member · team size{" "}
                {data.teamReadiness.requiredTeamSize}
              </p>
            </div>
            <Badge variant={data.teamReadiness.canGenerateBracket ? "default" : "destructive"}>
              {data.teamReadiness.canGenerateBracket ? "Siap" : "Belum siap"}
            </Badge>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-[var(--ink-muted)]">Team dipilih</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness.selectedTeamCount}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Team lengkap</dt>
              <dd className="mt-1 font-semibold">
                {data.teamReadiness.completeTeamCount}/
                {data.teamReadiness.expectedCompleteTeamCount}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Belum lengkap</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness.incompleteTeamCount}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Belum terassign</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness.unassignedEligibleCount}</dd>
            </div>
          </dl>
          {data.teamReadiness.blockers.length > 0 && (
            <p className="mt-4 text-sm text-destructive">{data.teamReadiness.blockers[0]}</p>
          )}
        </section>
      )}
    </div>
  );
}

function ParticipantsTab({ data }: { data: TournamentData }) {
  const participantMode = data.tournament.participantMode;
  const hasGeneratedTeams =
    participantMode === "team" &&
    data.participants.some(
      (participant) => participant.sourceType === "team" && participant.status === "selected",
    );
  const teamReview = participantMode === "team" && hasGeneratedTeams;
  const canRegenerateTeams =
    teamReview &&
    ["draft", "registration_open", "registration_closed"].includes(data.tournament.status) &&
    data.matches.length === 0 &&
    !data.stages.some((stage) => ["ready", "active", "completed", "locked"].includes(stage.status));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [eligibility, setEligibility] = useState("all");
  const [saving, setSaving] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [selectionEdited, setSelectionEdited] = useState(false);
  const [expandedTeams, setExpandedTeams] = useState<Set<string>>(new Set());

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

  const rows = useMemo(() => {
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

  async function generateTeams() {
    if (participantMode !== "team" || hasGeneratedTeams) return;
    setSaving(true);
    try {
      const result = (await generateTournamentTeams(data.tournament._id)) as { teamCount: number };
      toast.success(`${result.teamCount} team berhasil digenerate.`);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal generate team."));
    } finally {
      setSaving(false);
    }
  }

  async function regenerateTeams() {
    if (!canRegenerateTeams) return;
    if (
      !window.confirm(
        "Regenerate Team? Assignment player dan team dapat berubah. Bracket draft belum boleh memiliki match.",
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const result = (await generateTournamentTeams(data.tournament._id, true)) as {
        teamCount: number;
      };
      toast.success(`${result.teamCount} team berhasil diregenerate.`);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal regenerate team."));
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
            {participantMode === "individual" && (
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
          <select
            value={eligibility}
            onChange={(event) => setEligibility(event.target.value)}
            className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
            aria-label="Filter participant"
          >
            <option value="all">Semua</option>
            {teamReview ? (
              <>
                <option value="complete">Complete</option>
                <option value="incomplete">Incomplete</option>
              </>
            ) : (
              <>
                <option value="eligible">Eligible</option>
                <option value="invalid">Invalid</option>
                <option value="selected">Selected</option>
                <option value="reserve">Reserve</option>
              </>
            )}
          </select>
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
                            <Badge
                              variant={row.readiness === "complete" ? "default" : "destructive"}
                            >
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
                                    toast.error(
                                      extractErrorMessage(error, "Gagal update validity."),
                                    );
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

      {participantMode === "team" && (
        <section
          id="team-review"
          className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">{teamReview ? "Team Review" : "Team Setup"}</h2>
              {!hasGeneratedTeams && <p className="mt-2 font-medium">Team belum dibuat.</p>}
            </div>
            {hasGeneratedTeams && data.teamReadiness && (
              <Badge variant={data.teamReadiness.canGenerateBracket ? "default" : "destructive"}>
                {data.teamReadiness.canGenerateBracket ? "Team Ready" : "Belum siap"}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {hasGeneratedTeams
              ? `${data.teamReadiness?.selectedTeamCount ?? selectedTeamCount} team · ${data.teamReadiness?.assignedUniqueParticipantCount ?? 0} member assigned.`
              : `${data.teamReadiness?.eligibleParticipantCount ?? rows.filter((row) => row.eligible).length} eligible member siap dibagi dengan team size ${data.tournament.teamSize}.`}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            <div>
              <dt className="text-[var(--ink-muted)]">Total Teams</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness?.selectedTeamCount ?? 0}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Assigned Participants</dt>
              <dd className="mt-1 font-semibold">
                {data.teamReadiness?.assignedUniqueParticipantCount ?? 0}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Complete Teams</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness?.completeTeamCount ?? 0}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Incomplete Teams</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness?.incompleteTeamCount ?? 0}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Unassigned Members</dt>
              <dd className="mt-1 font-semibold">
                {data.teamReadiness?.unassignedEligibleCount ?? 0}
              </dd>
            </div>
          </dl>
          {!hasGeneratedTeams && (
            <p className="mt-4 text-sm text-[var(--ink-muted)]">
              Generate Team akan menyimpan assignment tournament secara canonical.
            </p>
          )}
          {data.teamReadiness?.blockers.length && hasGeneratedTeams ? (
            <ul className="mt-4 space-y-1 text-sm text-destructive">
              {data.teamReadiness.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          ) : null}
          {hasGeneratedTeams && (data.teamReadiness?.unassignedMembers?.length ?? 0) > 0 && (
            <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
              <h3 className="font-semibold">Belum Masuk Team</h3>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {data.teamReadiness?.unassignedMembers?.map((member, index) => (
                  <li key={`${member.displayName}-${index}`} className="text-sm">
                    <span className="font-medium">{member.displayName}</span>
                    {member.nickname && member.nickname !== member.displayName
                      ? ` (${member.nickname})`
                      : ""}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {hasGeneratedTeams ? (
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button
                variant="default"
                onClick={() =>
                  document
                    .getElementById("team-review-list")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                {data.teamReadiness?.canGenerateBracket ? "Review Team" : "Review / Perbaiki Team"}
              </Button>
              {canRegenerateTeams && (
                <Button variant="outline" onClick={() => void regenerateTeams()} disabled={saving}>
                  Regenerate Team
                </Button>
              )}
            </div>
          ) : (
            <Button className="mt-4" onClick={() => void generateTeams()} disabled={saving}>
              {saving ? "Memproses…" : "Generate Team"}
            </Button>
          )}
        </section>
      )}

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
              {(member.primaryRole || member.secondaryRole) && (
                <span className="text-[var(--ink-muted)]">
                  {member.primaryRole ? ` — ${member.primaryRole}` : ""}
                  {member.secondaryRole ? ` · ${member.secondaryRole}` : ""}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FormatTab({ data, adminToken }: { data: TournamentData; adminToken: string }) {
  const participantMode = data.tournament.participantMode;
  const initial = data.stages[0]?.config;
  const [preset, setPreset] = useState(data.tournament.formatPreset);
  const [groupCount, setGroupCount] = useState(initial?.groupCount ?? 1);
  const [topN, setTopN] = useState(initial?.advancement?.topN ?? 2);
  const [advancementMode, setAdvancementMode] = useState<"overall" | "per_group">(
    initial?.advancement?.mode ??
      (initial?.groupCount && initial.groupCount > 1 ? "per_group" : "overall"),
  );
  const [bestOf, setBestOf] = useState(initial?.bestOf ?? 1);
  const [seedingMethod, setSeedingMethod] = useState(
    data.stages.find((stage) => stage.type !== "round_robin")?.config.seedingMethod ?? "standings",
  );
  const [thirdPlace, setThirdPlace] = useState(initial?.thirdPlace ?? false);
  const [finalBestOf, setFinalBestOf] = useState(initial?.finalBestOf ?? initial?.bestOf ?? 1);
  const [finalStageSize, setFinalStageSize] = useState(initial?.advancement?.finalStageSize ?? 0);
  const [customTypes, setCustomTypes] = useState<string[]>(data.stages.map((stage) => stage.type));
  const [preview, setPreview] = useState<any>(null);
  const [advancement, setAdvancement] = useState<any>(null);
  const [manualQualifiers, setManualQualifiers] = useState<Set<string>>(new Set());
  const [manualSeedOrder, setManualSeedOrder] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const selectedCount = data.participants.filter(
    (participant) => participant.status === "selected",
  ).length;
  const reserveCount = data.participants.filter(
    (participant) => participant.status === "reserve",
  ).length;
  const invalidCount = data.participants.filter(
    (participant) => participant.status === "invalid",
  ).length;
  const selectedParticipants = data.participants.filter(
    (participant) => participant.status === "selected",
  );
  const eligibleCount =
    participantMode === "team"
      ? (data.teamReadiness?.eligibleParticipantCount ?? 0)
      : data.playerCandidates.filter(
          (player) =>
            player.eligible ?? (player.isValid && !["Batal", "No-show"].includes(player.status)),
        ).length;
  const stageToPreview =
    data.stages.find((stage) => stage.status === "configured") ??
    data.stages.find((stage) => stage.status === "draft");
  const previousStageCompleted =
    !stageToPreview ||
    stageToPreview.order === 1 ||
    data.stages.some(
      (stage) => stage.order === stageToPreview.order - 1 && stage.status === "completed",
    );
  const draftHasAdvancement =
    preset.includes("_to_") ||
    preset.startsWith("group_") ||
    (preset === "custom" && customTypes.length > 1);
  const balancedGroups =
    preset === "round_robin" ||
    preset === "round_robin_to_single" ||
    preset === "round_robin_to_double" ||
    preset === "round_robin_balanced" ||
    Boolean(initial?.balanced);
  const maxTeamsPerGroup = initial?.maxTeamsPerGroup ?? 8;
  const derivedGroupCount =
    balancedGroups && selectedCount >= 2
      ? Math.ceil(selectedCount / maxTeamsPerGroup)
      : Math.max(1, groupCount);
  const effectiveAdvancementMode = balancedGroups ? "per_group" : advancementMode;
  const finalStageOptions = Array.from({ length: 9 }, (_, index) => 2 ** (index + 1)).filter(
    (size) => size <= selectedCount && (!preset.includes("to_double") || size >= 4),
  );
  const defaultFinalStageSize = finalStageOptions.includes(8) ? 8 : (finalStageOptions.at(-1) ?? 0);
  const effectiveFinalStageSize = finalStageSize || defaultFinalStageSize;
  const persistedHasAdvancement = data.stages.some((stage) => stage.config.advancement);
  const persistedFingerprint = JSON.stringify({
    preset: data.tournament.formatPreset,
    groupCount: initial?.groupCount ?? 1,
    topN: persistedHasAdvancement ? (initial?.advancement?.topN ?? 2) : undefined,
    advancementMode: persistedHasAdvancement
      ? (initial?.advancement?.mode ?? "overall")
      : undefined,
    bestOf: initial?.bestOf ?? 1,
    seedingMethod:
      data.stages.find((stage) => stage.type !== "round_robin")?.config.seedingMethod ??
      "standings",
    thirdPlace: initial?.thirdPlace ?? false,
    finalBestOf: initial?.finalBestOf ?? initial?.bestOf ?? 1,
    customTypes: data.stages.map((stage) => stage.type),
  });
  const draftFingerprint = JSON.stringify({
    preset,
    groupCount: balancedGroups ? derivedGroupCount : groupCount,
    topN: draftHasAdvancement ? topN : undefined,
    advancementMode: draftHasAdvancement ? effectiveAdvancementMode : undefined,
    bestOf,
    seedingMethod,
    thirdPlace,
    finalBestOf,
    finalStageSize: draftHasAdvancement ? effectiveFinalStageSize : undefined,
    customTypes,
  });
  const formatDirty = draftFingerprint !== persistedFingerprint;
  const livePreview = useQuery(
    anyApi.tournaments.previewStage,
    stageToPreview &&
      canRequestStagePreview(stageToPreview, selectedCount, formatDirty, previousStageCompleted)
      ? {
          adminToken,
          tournamentId: data.tournament._id as Id<"tournaments">,
          stageId: stageToPreview._id as Id<"tournamentStages">,
          expectedRevision: data.tournament.revision,
        }
      : "skip",
  ) as { groups?: Array<{ name: string; participantIds: string[] }> } | undefined;
  const completedRoundRobin = data.stages.find(
    (stage) =>
      stage.type === "round_robin" && stage.status === "completed" && stage.config.advancement,
  );
  const topologyLocked =
    data.tournament.status === "ongoing" ||
    data.matches.some((match) => match.status === "finished") ||
    data.stages.some((stage) => ["active", "completed", "locked"].includes(stage.status));
  const groupSizes = Array.from(
    { length: Math.max(1, derivedGroupCount) },
    (_, index) =>
      Math.floor(selectedCount / Math.max(1, derivedGroupCount)) +
      (index < selectedCount % Math.max(1, derivedGroupCount) ? 1 : 0),
  );
  const expectedRoundRobinMatches = groupSizes.reduce(
    (total, size) => total + (size * (size - 1)) / 2,
    0,
  );
  const expectedQualifierCount =
    effectiveFinalStageSize ||
    (effectiveAdvancementMode === "per_group" ? topN * derivedGroupCount : topN);
  const playoffSize =
    expectedQualifierCount > 0 ? 2 ** Math.ceil(Math.log2(expectedQualifierCount)) : 0;
  const expectedPlayoffByes = Math.max(0, playoffSize - expectedQualifierCount);
  const groupPreview = useMemo(() => {
    const source = preview?.groups?.length
      ? preview.groups
      : livePreview?.groups?.length
        ? livePreview.groups
        : Array.from({ length: Math.max(1, derivedGroupCount) }, (_, index) => ({
            name: groupName(index),
            participantIds: selectedParticipants
              .filter((participant) => participant.group === groupName(index))
              .map((participant) => participant._id),
          }));
    return source;
  }, [derivedGroupCount, livePreview, preview, selectedParticipants]);
  const groupEditStage = data.stages.find((stage) => stage.type === "round_robin");
  const groupAssignmentLabel =
    groupEditStage?.groupAssignmentSource === "admin"
      ? "Admin-adjusted distribution"
      : "Auto-generated distribution";
  const groupEditLocked =
    data.tournament.status === "ongoing" ||
    data.matches.some((match) => match.status === "finished") ||
    data.stages.some((stage) => ["active", "completed", "locked"].includes(stage.status));

  async function save() {
    if (
      data.matches.length > 0 &&
      !window.confirm(
        "Perubahan format akan membuat bracket perlu digenerate ulang. Participant dan pendaftaran tidak akan dihapus. Jadwal yang belum memiliki hasil akan dibuat ulang.",
      )
    )
      return;
    setBusy(true);
    setPreview(null);
    try {
      await saveTournamentFormat({
        tournamentId: data.tournament._id,
        formatPreset: preset,
        groupCount: derivedGroupCount,
        topN,
        advancementMode: effectiveAdvancementMode,
        bestOf,
        seedingMethod: seedingMethod as "standings" | "snake" | "manual",
        thirdPlace,
        finalBestOf,
        finalStageSize: draftHasAdvancement ? effectiveFinalStageSize : undefined,
        maxTeamsPerGroup: balancedGroups ? maxTeamsPerGroup : undefined,
        customStages:
          preset === "custom"
            ? customTypes.map((type, index) => ({
                type,
                groupCount: type === "round_robin" ? derivedGroupCount : 1,
                topN: index < customTypes.length - 1 ? topN : undefined,
                advancementMode: derivedGroupCount > 1 ? "per_group" : "overall",
                bestOf,
                finalStageSize:
                  index < customTypes.length - 1 ? effectiveFinalStageSize : undefined,
              }))
            : undefined,
      });
      setPreview(null);
      toast.success("Format disimpan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menyimpan format."));
    } finally {
      setBusy(false);
    }
  }

  async function runPreview() {
    if (!stageToPreview) return toast.error("Simpan stage draft terlebih dahulu.");
    setBusy(true);
    try {
      const result = await previewTournamentStage({
        tournamentId: data.tournament._id,
        stageId: stageToPreview._id,
        expectedRevision: data.tournament.revision,
      });
      setPreview(result);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal membuat preview."));
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!stageToPreview || !preview) return;
    if (
      !window.confirm(
        "Terapkan preview ini? Match production akan dibuat tanpa menimpa match existing.",
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await applyTournamentStage({
        tournamentId: data.tournament._id,
        stageId: stageToPreview._id,
        expectedRevision: preview.revision,
        previewToken: preview.previewToken,
      });
      toast.success("Stage diterapkan.");
      setPreview(null);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menerapkan stage."));
    } finally {
      setBusy(false);
    }
  }

  async function generateBracket(stageId: string) {
    setBusy(true);
    try {
      const result = await previewTournamentStage({
        tournamentId: data.tournament._id,
        stageId,
        expectedRevision: data.tournament.revision,
      });
      await applyTournamentStage({
        tournamentId: data.tournament._id,
        stageId,
        expectedRevision: result.revision,
        previewToken: result.previewToken,
      });
      toast.success("Bracket berhasil digenerate.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal generate bracket."));
    } finally {
      setBusy(false);
    }
  }

  async function publishBracket(stageId: string) {
    if (!window.confirm("Publish bracket stage ini? Match akan terlihat oleh publik.")) return;
    setBusy(true);
    try {
      await publishTournamentStage(data.tournament._id, stageId, data.tournament.revision);
      toast.success("Stage berhasil dipublikasikan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal publish stage."));
    } finally {
      setBusy(false);
    }
  }

  async function previewAdvancement() {
    if (!completedRoundRobin) return;
    setBusy(true);
    try {
      const result = await previewTournamentAdvancement({
        tournamentId: data.tournament._id,
        stageId: completedRoundRobin._id,
        expectedRevision: data.tournament.revision,
      });
      setAdvancement(result);
      setManualQualifiers(new Set(result.qualifierIds));
      setManualSeedOrder(result.qualifierIds);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menghitung advancement."));
    } finally {
      setBusy(false);
    }
  }

  async function confirmAdvancement() {
    if (!completedRoundRobin || !advancement) return;
    if (!window.confirm("Konfirmasi qualifier dan lanjutkan ke review Stage 2?")) return;
    setBusy(true);
    try {
      const automatic = new Set<string>(advancement.qualifierIds);
      const selectedQualifierIds = [...manualQualifiers];
      const qualifierOverride =
        selectedQualifierIds.length !== automatic.size ||
        selectedQualifierIds.some((participantId) => !automatic.has(participantId));
      await confirmTournamentAdvancement({
        tournamentId: data.tournament._id,
        stageId: completedRoundRobin._id,
        expectedRevision: data.tournament.revision,
        manualQualifierIds:
          !advancement.canAdvance || qualifierOverride ? selectedQualifierIds : undefined,
        manualSeedOrder: seedingMethod === "manual" ? manualSeedOrder : undefined,
      });
      toast.success("Qualifier dikonfirmasi. Preview stage berikutnya sekarang tersedia.");
      setAdvancement(null);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal confirm qualifier."));
    } finally {
      setBusy(false);
    }
  }

  async function moveParticipant(participantId: string, group: string) {
    if (!groupEditStage || groupEditLocked) return;
    const groupByParticipant = new Map<string, string>(
      groupPreview.flatMap((candidate: any) =>
        candidate.participantIds.map((id: string) => [String(id), candidate.name] as const),
      ),
    );
    const currentGroup = groupByParticipant.get(participantId);
    groupByParticipant.set(participantId, group);
    if (currentGroup && currentGroup !== group) {
      const currentMembers = selectedParticipants.filter(
        (participant) => groupByParticipant.get(participant._id) === currentGroup,
      );
      if (currentMembers.length < 2) {
        const swap = selectedParticipants.find(
          (participant) =>
            participant._id !== participantId && groupByParticipant.get(participant._id) === group,
        );
        if (swap) groupByParticipant.set(swap._id, currentGroup);
      }
    }
    setBusy(true);
    try {
      await updateTournamentGroupAssignments({
        tournamentId: data.tournament._id,
        stageId: groupEditStage._id,
        expectedRevision: data.tournament.revision,
        assignments: selectedParticipants.map((participant) => ({
          participantId: participant._id,
          group: groupByParticipant.get(participant._id) ?? group,
        })),
      });
      setPreview(null);
      toast.success("Pembagian group diperbarui.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal memperbarui group."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        {topologyLocked && (
          <div className="mb-4 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-sm">
            <p className="font-semibold text-[var(--warning)]">
              Struktur dikunci karena pertandingan sudah berjalan.
            </p>
            <p className="mt-1 text-[var(--ink-muted)]">
              Format, jumlah group, top N, dan seeding tidak bisa diubah setelah match berjalan atau
              memiliki hasil.
            </p>
          </div>
        )}
        <div className="grid gap-4 lg:grid-cols-4">
          <Field label="Format Preset" className="lg:col-span-2">
            <SoftSelect value={preset} onValueChange={setPreset} disabled={topologyLocked}>
              {PRESETS.map(([value, text]) => (
                <SoftSelectItem key={value} value={value}>
                  {text}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </Field>
          <Field label={balancedGroups ? "Group count (derived)" : "Group count"}>
            <Input
              type="number"
              min={1}
              value={derivedGroupCount}
              readOnly={balancedGroups}
              aria-readonly={balancedGroups}
              disabled={topologyLocked}
              className={
                balancedGroups ? "bg-[var(--surface-frame)] text-[var(--ink-secondary)]" : undefined
              }
              onChange={(event) => {
                const next = Number(event.target.value);
                setGroupCount(next);
                setAdvancementMode(next > 1 ? "per_group" : "overall");
              }}
            />
          </Field>
          <Field label="Top N">
            <Input
              type="number"
              min={1}
              value={topN}
              disabled={topologyLocked}
              onChange={(event) => setTopN(Number(event.target.value))}
            />
          </Field>
          <Field label="Qualification mode">
            <SoftSelect
              value={effectiveAdvancementMode}
              onValueChange={(value) => setAdvancementMode(value as "overall" | "per_group")}
              disabled={topologyLocked || balancedGroups}
            >
              <SoftSelectItem value="per_group">Top N per group</SoftSelectItem>
              <SoftSelectItem value="overall" disabled={derivedGroupCount > 1}>
                Top N overall{derivedGroupCount > 1 ? " (1 group only)" : ""}
              </SoftSelectItem>
            </SoftSelect>
          </Field>
          {draftHasAdvancement && finalStageOptions.length > 0 && (
            <Field label="Ukuran Final Stage">
              <SoftSelect
                value={String(effectiveFinalStageSize)}
                onValueChange={(value) => setFinalStageSize(Number(value))}
                disabled={topologyLocked}
              >
                {finalStageOptions.map((size) => (
                  <SoftSelectItem key={size} value={String(size)}>
                    Top {size}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </Field>
          )}
          <Field label="Best-of">
            <Input
              type="number"
              min={1}
              step={2}
              value={bestOf}
              disabled={topologyLocked}
              onChange={(event) => setBestOf(Number(event.target.value))}
            />
          </Field>
          <Field label="Final best-of">
            <Input
              type="number"
              min={1}
              step={2}
              value={finalBestOf}
              disabled={topologyLocked}
              onChange={(event) => setFinalBestOf(Number(event.target.value))}
            />
          </Field>
          <Field label="Seeding qualifier">
            <SoftSelect
              value={seedingMethod}
              onValueChange={setSeedingMethod}
              disabled={topologyLocked}
            >
              <SoftSelectItem value="standings">Standings order</SoftSelectItem>
              <SoftSelectItem value="snake">Snake seeding</SoftSelectItem>
              <SoftSelectItem value="manual">Manual adjustment</SoftSelectItem>
            </SoftSelect>
          </Field>
          <label className="flex min-h-11 items-center gap-3 rounded-xl border border-input px-3 text-sm">
            <input
              type="checkbox"
              checked={thirdPlace}
              disabled={topologyLocked}
              onChange={(event) => setThirdPlace(event.target.checked)}
            />
            Third-place match (Single Elimination)
          </label>
        </div>

        <div className="mt-4 rounded-xl bg-[var(--surface-frame)] p-4 text-sm">
          <p className="font-semibold">Format consequence</p>
          <p className="mt-1 text-[var(--ink-muted)]">
            {selectedCount} team · {derivedGroupCount} grup · {groupSizes.join("/")} team/grup ·{" "}
            {expectedRoundRobinMatches} pertandingan Round Robin ·{" "}
            {effectiveFinalStageSize
              ? `Final Stage Top ${effectiveFinalStageSize}`
              : effectiveAdvancementMode === "per_group"
                ? `Top ${topN}/grup`
                : `Top ${topN} overall`}{" "}
            → {expectedQualifierCount} team playoff · {expectedPlayoffByes} BYE
          </p>
          {balancedGroups && selectedCount >= 2 && (
            <p className="mt-2 text-[var(--ink-muted)]">
              Distribusi otomatis seimbang, maksimal {maxTeamsPerGroup} team per group. Group dan
              fixture Round Robin berdiri sendiri.
            </p>
          )}
          {!balancedGroups && groupCount === 1 && selectedCount >= 16 && (
            <p className="mt-2 text-amber-700">
              {selectedCount} team dalam 1 grup akan menghasilkan {expectedRoundRobinMatches}{" "}
              pertandingan Round Robin.
            </p>
          )}
          {!balancedGroups && selectedCount >= 8 && groupCount === 1 && (
            <p className="mt-2 text-[var(--ink-muted)]">
              Rekomendasi: {Math.max(2, Math.ceil(selectedCount / 4))} grup × sekitar 4 team. Ini
              hanya rekomendasi; admin tetap dapat memilih konfigurasi lain.
            </p>
          )}
        </div>

        {preset === "custom" && (
          <div className="mt-5 space-y-3 border-t border-[var(--line)] pt-5">
            {customTypes.map((type, index) => (
              <div
                key={`${type}-${index}`}
                className="flex flex-col gap-2 rounded-xl border border-[var(--line)] p-3 sm:flex-row sm:items-center"
              >
                <span className="text-sm font-semibold">{index + 1}.</span>
                <SoftSelect
                  value={type}
                  disabled={topologyLocked}
                  onValueChange={(newValue) =>
                    setCustomTypes((current) =>
                      current.map((item, itemIndex) => (itemIndex === index ? newValue : item)),
                    )
                  }
                >
                  <SoftSelectItem value="round_robin">Round Robin</SoftSelectItem>
                  <SoftSelectItem value="single_elimination">Single Elimination</SoftSelectItem>
                  <SoftSelectItem value="double_elimination">Double Elimination</SoftSelectItem>
                </SoftSelect>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={index === 0 || topologyLocked}
                    onClick={() => setCustomTypes(move(customTypes, index, index - 1))}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={index === customTypes.length - 1 || topologyLocked}
                    onClick={() => setCustomTypes(move(customTypes, index, index + 1))}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={customTypes.length === 1 || topologyLocked}
                    onClick={() =>
                      setCustomTypes(customTypes.filter((_, itemIndex) => itemIndex !== index))
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
            <Button
              variant="outline"
              disabled={customTypes.length >= 4 || topologyLocked}
              onClick={() => setCustomTypes([...customTypes, "single_elimination"])}
            >
              <Plus /> Tambah Stage
            </Button>
          </div>
        )}

        <div
          data-ui-role="format-actions"
          className="mt-5 flex flex-col gap-2 border-t border-[var(--line)] pt-5 sm:flex-row sm:items-center sm:justify-end"
        >
          {!formatDirty && (
            <p className="self-center text-sm text-[var(--ink-muted)]">Format tersimpan</p>
          )}
          <Button
            data-ui-role="format-preview-action"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={runPreview}
            disabled={busy || !stageToPreview}
          >
            Preview Format
          </Button>
          <Button
            data-ui-role="format-save-action"
            className="w-full sm:w-auto"
            onClick={save}
            disabled={busy || topologyLocked || !formatDirty}
          >
            <Save /> Simpan Format
          </Button>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          [participantMode === "team" ? "Eligible Members" : "Eligible", eligibleCount],
          [participantMode === "team" ? "Selected Teams" : "Selected", selectedCount],
          ["Reserve", reserveCount],
          ["Invalid", invalidCount],
          ["BYE", preview?.byeCount ?? "—"],
        ].map(([title, value]) => (
          <div
            key={title}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
          >
            <p className="text-xs text-[var(--ink-muted)]">{title}</p>
            <p className="mt-2 text-2xl font-bold">{value}</p>
          </div>
        ))}
      </section>

      {groupEditStage &&
        (groupEditStage.config.groupCount > 1 || groupEditStage.config.balanced) && (
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold">Group Review</h2>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  {groupAssignmentLabel}. Admin dapat memindahkan team sebelum Stage 1 memiliki
                  hasil.
                </p>
              </div>
              {groupEditLocked && <Badge variant="outline">Terkunci setelah hasil</Badge>}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {groupPreview.map((group: any) => (
                <article key={group.name} className="rounded-xl border border-[var(--line)] p-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">Group {group.name}</h3>
                    <span className="text-xs text-[var(--ink-muted)]">
                      {group.participantIds.length} team
                    </span>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {group.participantIds.map((participantId: string) => (
                      <li
                        key={participantId}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-frame)] px-2 py-2 text-sm"
                      >
                        <span className="min-w-0 truncate">
                          {participantName(data, participantId)}
                        </span>
                        <select
                          className="min-h-8 shrink-0 rounded-lg border border-input bg-background px-2 text-xs"
                          value={group.name}
                          disabled={busy || groupEditLocked}
                          aria-label={`Group ${participantName(data, participantId)}`}
                          onChange={(event) =>
                            void moveParticipant(participantId, event.target.value)
                          }
                        >
                          {groupPreview.map((option: any) => (
                            <option key={option.name} value={option.name}>
                              Group {option.name}
                            </option>
                          ))}
                        </select>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>
        )}

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <h2 className="font-semibold">Stage Timeline</h2>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {data.stages.map((stage) => {
            const stageAvailableNow =
              stage.order === 1 ||
              data.stages.some(
                (previousStage) =>
                  previousStage.order === stage.order - 1 && previousStage.status === "completed",
              );
            const stageReadyForGenerate =
              stageAvailableNow &&
              (participantMode !== "team" || data.teamReadiness?.canGenerateBracket === true);
            const stageBlocker = !stageAvailableNow
              ? `Menunggu Stage ${stage.order - 1} selesai.`
              : data.teamReadiness?.blockers[0];
            return (
              <article
                key={stage._id}
                className="flex h-full flex-col rounded-xl border border-[var(--line)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[var(--ink-muted)]">Stage {stage.order}</p>
                    <h3 className="mt-1 font-semibold">{stage.name}</h3>
                  </div>
                  <Badge variant="outline">{label(stage.status)}</Badge>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-[var(--ink-muted)]">Source</dt>
                    <dd className="mt-1">
                      {stage.order === 1 ? "Tournament participants" : "Previous stage qualifiers"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Best-of</dt>
                    <dd className="mt-1">{stage.config.bestOf}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Group</dt>
                    <dd className="mt-1">{stage.config.groupCount}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Advancement</dt>
                    <dd className="mt-1">
                      {stage.config.advancement
                        ? `${stage.config.advancement.mode} top ${stage.config.advancement.topN}`
                        : "Final stage"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Seeding</dt>
                    <dd className="mt-1">
                      {stage.config.seedingMethod ? label(stage.config.seedingMethod) : "—"}
                    </dd>
                  </div>
                </dl>
                {stage.type === "double_elimination" && (
                  <p className="mt-3 text-xs text-[var(--ink-muted)]">
                    Grand Final memakai one-series final; bracket reset tidak diaktifkan pada Phase
                    1.
                  </p>
                )}
                {["configured", "draft"].includes(stage.status) && (
                  <div className="mt-auto border-t border-[var(--line)] pt-4">
                    {stageBlocker && !stageReadyForGenerate && (
                      <p className="mb-3 text-xs text-[var(--ink-muted)]">{stageBlocker}</p>
                    )}
                    <Button
                      variant={stageReadyForGenerate ? "default" : "secondary"}
                      className="w-full sm:w-auto"
                      onClick={() => void generateBracket(stage._id)}
                      disabled={busy || !stageReadyForGenerate}
                    >
                      {stage.order === 1 ? "Generate Stage 1" : "Generate Stage 2"}
                    </Button>
                  </div>
                )}
                {stage.status === "ready" && (
                  <div className="mt-auto flex flex-col gap-2 border-t border-[var(--line)] pt-4 sm:grid sm:grid-cols-2">
                    <Button
                      variant="outline"
                      onClick={() => void publishBracket(stage._id)}
                      disabled={busy}
                    >
                      Publish Bracket
                    </Button>
                    <Button
                      disabled={data.tournament.status !== "ongoing"}
                      onClick={() => void startTournamentStage(data.tournament._id, stage._id)}
                    >
                      Mulai Stage
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {preview && (
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <div className="border-b border-[var(--line)] pb-4">
            <div>
              <h2 className="font-semibold">Bracket / Pairing Preview</h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {preview.matches.length} match · {preview.participantCount} participant ·{" "}
                {preview.byeCount} BYE. Preview belum menulis production.
              </p>
              {stageToPreview?.type === "round_robin" && preview.matches.length > 100 && (
                <p className="mt-2 text-sm text-amber-700">
                  {preview.participantCount} team akan menghasilkan {preview.matches.length} match
                  pada{" "}
                  {stageToPreview.config.groupCount > 1
                    ? "Round Robin per group"
                    : "Single Round Robin"}
                  .
                </p>
              )}
            </div>
            <div
              data-ui-role="preview-actions"
              className="mt-4 flex flex-col gap-2 border-t border-[var(--line)] pt-4 sm:flex-row sm:justify-end"
            >
              <Button className="w-full sm:w-auto" onClick={apply} disabled={busy}>
                Terapkan
              </Button>
            </div>
          </div>
          <div className="mt-4 overflow-x-auto">
            {stageToPreview?.type === "round_robin" ? (
              <div className="min-w-[680px] space-y-3">
                {(preview.groups?.length
                  ? preview.groups
                  : [{ name: undefined, participantIds: [] }]
                ).map((group: any) => {
                  const groupMatches = group.name
                    ? preview.matches.filter((match: any) => match.group === group.name)
                    : preview.matches;
                  const groupRounds = [
                    ...new Set<number>(groupMatches.map((match: any) => Number(match.round))),
                  ];
                  return (
                    <section
                      key={group.name ?? "overall"}
                      className="rounded-xl bg-[var(--surface-frame)] p-3"
                    >
                      {group.name && (
                        <>
                          <h3 className="text-sm font-semibold">Group {group.name}</h3>
                          <p className="mt-1 text-xs text-[var(--ink-muted)]">
                            {group.participantIds.length} team · {groupRounds.length} round
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2 text-xs">
                            {group.participantIds.map((participantId: string) => (
                              <span
                                key={participantId}
                                className="rounded-lg border border-[var(--line)] px-2 py-1"
                              >
                                {participantName(data, participantId)}
                              </span>
                            ))}
                          </div>
                        </>
                      )}
                      <div className="mt-3 space-y-2">
                        {groupRounds.map((round) => (
                          <div key={round} className="rounded-lg border border-[var(--line)] p-2">
                            <h4 className="text-xs font-semibold">Round {round}</h4>
                            <div className="mt-2 grid gap-2 lg:grid-cols-2">
                              {groupMatches
                                .filter((match: any) => match.round === round)
                                .map((match: any) => (
                                  <div
                                    key={match.key}
                                    className="rounded-lg border border-[var(--line)] p-2 text-xs"
                                  >
                                    <p className="text-[var(--ink-muted)]">
                                      Match {match.matchNumber}
                                    </p>
                                    <p className="mt-1">
                                      {participantName(data, match.participantAId)} vs{" "}
                                      {participantName(data, match.participantBId)}
                                    </p>
                                  </div>
                                ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="grid min-w-[680px] grid-cols-2 gap-2 lg:grid-cols-3">
                {preview.matches.map((match: any) => (
                  <div
                    key={match.key}
                    className="rounded-xl border border-[var(--line)] p-3 text-xs"
                  >
                    <p className="text-[var(--ink-muted)]">
                      {match.group ? `Group ${match.group} · ` : ""}
                      {match.section ? `${label(match.section)} · ` : ""}R{match.round} M
                      {match.matchNumber}
                    </p>
                    <p className="mt-2">
                      {participantName(data, match.participantAId)} vs{" "}
                      {participantName(data, match.participantBId)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {completedRoundRobin && (
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold">Qualifier Preview</h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Standings dihitung server-side. Tie unresolved tidak diteruskan otomatis.
              </p>
            </div>
            <Button variant="outline" onClick={previewAdvancement} disabled={busy}>
              Hitung Qualifier
            </Button>
          </div>
          {advancement && (
            <div className="mt-4">
              <p className="mb-3 rounded-xl bg-[var(--surface-frame)] p-3 text-sm font-semibold">
                {advancement.requiredQualifierCount} Team Qualified ·{" "}
                {advancement.qualifierSlotsByGroup?.some((entry: any) => entry.group)
                  ? advancement.qualifierSlotsByGroup
                      .filter((entry: any) => entry.group)
                      .map((entry: any) => `Group ${entry.group} Top ${entry.slots}`)
                      .join(" · ")
                  : completedRoundRobin.config.advancement?.mode === "per_group"
                    ? `Top ${completedRoundRobin.config.advancement.topN} per group`
                    : `Top ${completedRoundRobin.config.advancement?.topN} overall`}
              </p>
              {advancement.unresolvedParticipantIds.length > 0 && (
                <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  Manual resolution required. Pilih tepat {advancement.requiredQualifierCount}{" "}
                  qualifier.
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr>
                      {["", "Rank", "Participant", "Group", "P", "W", "L", "Points", "Diff"].map(
                        (head) => (
                          <th key={head} className="border-b border-[var(--line)] px-3 py-2">
                            {head}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {advancement.standings.map((row: any) => (
                      <tr key={`${row.group}-${row.participantId}`}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={manualQualifiers.has(row.participantId)}
                            disabled={busy}
                            onChange={() => {
                              const next = toggleSet(manualQualifiers, row.participantId);
                              setManualQualifiers(next);
                              setManualSeedOrder((current) =>
                                next.has(row.participantId)
                                  ? current.includes(row.participantId)
                                    ? current
                                    : [...current, row.participantId]
                                  : current.filter((id) => id !== row.participantId),
                              );
                            }}
                          />
                        </td>
                        <td className="px-3 py-2">{row.rank}</td>
                        <td className="px-3 py-2 font-semibold">{row.displayName}</td>
                        <td className="px-3 py-2">{row.group ?? "—"}</td>
                        <td className="px-3 py-2">{row.played}</td>
                        <td className="px-3 py-2">{row.wins}</td>
                        <td className="px-3 py-2">{row.losses}</td>
                        <td className="px-3 py-2">{row.points}</td>
                        <td className="px-3 py-2">{row.scoreDiff}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {seedingMethod === "manual" && (
                <div className="mt-4 rounded-xl border border-[var(--line)] p-3">
                  <p className="text-sm font-semibold">Urutan seed manual</p>
                  <div className="mt-3 space-y-2">
                    {manualSeedOrder.map((participantId, index) => (
                      <div
                        key={participantId}
                        className="flex items-center justify-between gap-3 rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-sm"
                      >
                        <span>
                          {index + 1}. {participantName(data, participantId)}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={index === 0}
                            onClick={() =>
                              setManualSeedOrder(move(manualSeedOrder, index, index - 1))
                            }
                            aria-label={`Naikkan seed ${participantName(data, participantId)}`}
                          >
                            <ArrowUp />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={index === manualSeedOrder.length - 1}
                            onClick={() =>
                              setManualSeedOrder(move(manualSeedOrder, index, index + 1))
                            }
                            aria-label={`Turunkan seed ${participantName(data, participantId)}`}
                          >
                            <ArrowDown />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-4 flex justify-end">
                <Button onClick={confirmAdvancement} disabled={busy}>
                  <Check /> Confirm Advancement
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function StandingsTable({ rows }: { rows: TournamentData["standings"] }) {
  if (rows.length === 0) return null;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[620px] text-left text-sm">
        <thead>
          <tr>
            {["Rank", "Participant", "Group", "P", "W", "L", "Points", "Diff"].map((heading) => (
              <th key={heading} className="border-b border-[var(--line)] px-3 py-2 text-xs">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.group}-${row.participantId}`}>
              <td className="px-3 py-2">{row.rank}</td>
              <td className="px-3 py-2 font-semibold">{row.displayName}</td>
              <td className="px-3 py-2">{row.group ?? "—"}</td>
              <td className="px-3 py-2">{row.played}</td>
              <td className="px-3 py-2">{row.wins}</td>
              <td className="px-3 py-2">{row.losses}</td>
              <td className="px-3 py-2">{row.points}</td>
              <td className="px-3 py-2">{row.scoreDiff}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MatchesTab({ data }: { data: TournamentData }) {
  const participants = new Map(
    data.participants.map((participant) => [participant._id, participant]),
  );
  return (
    <div className="space-y-5">
      {data.stages.map((stage) => {
        const matches = data.matches
          .filter((match) => match.stageId === stage._id)
          .sort((a, b) => a.round - b.round || a.matchNumber - b.matchNumber);
        const standings = data.standings.filter((row) => row.stageId === stage._id);
        const groupNames = [
          ...new Set(
            [...matches.map((match) => match.group), ...standings.map((row) => row.group)].filter(
              (group): group is string => Boolean(group),
            ),
          ),
        ].sort();
        const rrGroups: Array<string | undefined> =
          groupNames.length > 0 ? groupNames : [undefined];
        return (
          <section
            key={stage._id}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs text-[var(--ink-muted)]">Stage {stage.order}</p>
                <h2 className="font-semibold">{stage.name}</h2>
              </div>
              <Badge variant="outline">{label(stage.status)}</Badge>
            </div>
            {stage.type !== "round_robin" && <StandingsTable rows={standings} />}
            {matches.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--ink-muted)]">
                Belum ada production match. Buka Format & Bracket untuk preview dan menerapkan.
              </p>
            ) : stage.type === "round_robin" ? (
              <div className="mt-4 space-y-4">
                {matches.length > 100 && (
                  <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                    {stage.participantIds?.length ?? data.participants.length} team akan
                    menghasilkan {matches.length} pertandingan pada Single Round Robin.
                  </p>
                )}
                {rrGroups.map((group) => {
                  const groupMatches = group
                    ? matches.filter((match) => match.group === group)
                    : matches.filter((match) => !match.group);
                  const groupStandings = group
                    ? standings.filter((row) => row.group === group)
                    : standings.filter((row) => !row.group);
                  const groupRounds = [...new Set(groupMatches.map((match) => match.round))];
                  return (
                    <section
                      key={group ?? "overall"}
                      className="rounded-xl bg-[var(--surface-frame)] p-3"
                    >
                      <h3 className="text-sm font-semibold">
                        {group ? `Group ${group}` : "Round Robin"}
                      </h3>
                      <StandingsTable rows={groupStandings} />
                      <div className="mt-4 space-y-3">
                        {groupRounds.map((round) => (
                          <section
                            key={round}
                            className="rounded-xl border border-[var(--line)] p-3"
                          >
                            <h4 className="text-sm font-semibold">Round {round}</h4>
                            <div className="mt-3 grid gap-3 lg:grid-cols-2">
                              {groupMatches
                                .filter((match) => match.round === round)
                                .map((match) => (
                                  <MatchCard
                                    key={match._id}
                                    match={match}
                                    participants={participants}
                                    stageType={stage.type}
                                    timezoneLabel={data.room.timezoneLabel}
                                    tournamentId={data.tournament._id}
                                  />
                                ))}
                            </div>
                          </section>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {matches.map((match) => (
                  <MatchCard
                    key={match._id}
                    match={match}
                    participants={participants}
                    stageType={stage.type}
                    timezoneLabel={data.room.timezoneLabel}
                    tournamentId={data.tournament._id}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function MatchCard({
  match,
  participants,
  stageType,
  timezoneLabel,
  tournamentId,
}: {
  match: TournamentMatch;
  participants: Map<string, Participant>;
  stageType: Stage["type"];
  timezoneLabel?: string;
  tournamentId: string;
}) {
  const [scoreA, setScoreA] = useState(match.scoreA ?? 0);
  const [scoreB, setScoreB] = useState(match.scoreB ?? 0);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [scheduleInput, setScheduleInput] = useState(
    epochToLocalInput(match.scheduledAt, timezoneLabel),
  );
  const isFinished = match.status === "finished";

  useEffect(() => {
    if (!editing) {
      setScoreA(match.scoreA ?? 0);
      setScoreB(match.scoreB ?? 0);
    }
  }, [editing, match.scoreA, match.scoreB]);

  async function saveSchedule() {
    if (busy) return;
    setBusy(true);
    try {
      const epoch = scheduleInput ? localInputToEpoch(scheduleInput, timezoneLabel) : null;
      if (epoch !== null && epoch < Date.now()) {
        if (!window.confirm("Waktu yang dipilih sudah lewat. Tetapkan jadwal ini?")) {
          setBusy(false);
          return;
        }
      }
      await setTournamentMatchSchedule({
        tournamentId,
        matchId: match._id,
        scheduledAt: epoch,
      });
      setShowScheduleEditor(false);
      toast.success("Jadwal match disimpan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menyimpan jadwal match."));
    } finally {
      setBusy(false);
    }
  }

  async function clearSchedule() {
    if (busy) return;
    if (!window.confirm("Hapus jadwal match ini?")) return;
    setBusy(true);
    try {
      await setTournamentMatchSchedule({
        tournamentId,
        matchId: match._id,
        scheduledAt: null,
      });
      setShowScheduleEditor(false);
      toast.success("Jadwal match dihapus.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menghapus jadwal match."));
    } finally {
      setBusy(false);
    }
  }

  function cancelEdit() {
    setScoreA(match.scoreA ?? 0);
    setScoreB(match.scoreB ?? 0);
    setEditing(false);
  }

  async function saveInitialResult() {
    if (busy) return;
    setBusy(true);
    try {
      await updateTournamentMatchResult(match._id, scoreA, scoreB);
      toast.success("Hasil match disimpan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menyimpan hasil match."));
    } finally {
      setBusy(false);
    }
  }

  async function saveCorrection() {
    if (busy) return;
    const oldWinner = match.winnerParticipantId;
    const newWinner = scoreA > scoreB ? match.participantAId : match.participantBId;
    const impact =
      stageType === "round_robin"
        ? newWinner !== oldWinner
          ? "Pemenang, klasemen, dan qualifier sementara akan dihitung ulang."
          : "Klasemen dan qualifier sementara akan dihitung ulang."
        : newWinner !== oldWinner
          ? "Pemenang dan pertandingan lanjutan akan berubah."
          : "";
    if (
      !window.confirm(
        `Ubah hasil pertandingan?\n\nHasil ${match.scoreA ?? 0}–${match.scoreB ?? 0} akan diubah menjadi ${scoreA}–${scoreB}.${impact ? `\n${impact}` : ""}`,
      )
    )
      return;
    setBusy(true);
    try {
      await correctTournamentMatchResult(match._id, scoreA, scoreB);
      setEditing(false);
      toast.success("Hasil pertandingan diperbarui.");
    } catch (error) {
      cancelEdit();
      toast.error(extractErrorMessage(error, "Gagal memperbarui hasil pertandingan."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="rounded-xl border border-[var(--line)] p-4">
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
        <span>
          {match.group ? `Group ${match.group} · ` : ""}
          {match.bracketSection ? `${label(match.bracketSection)} · ` : ""}R{match.round} M
          {match.matchNumber}
        </span>
        <Badge variant="outline">{label(match.status)}</Badge>
      </div>
      {match.scheduledAt && !showScheduleEditor && (
        <div className="mt-2 flex items-center gap-2 text-xs">
          <span className="font-medium">
            {formatEpochSchedule(match.scheduledAt, timezoneLabel)}
          </span>
          {!isFinished && (
            <>
              <button
                type="button"
                className="text-[var(--accent)] hover:underline"
                onClick={() => setShowScheduleEditor(true)}
              >
                Ubah Jadwal
              </button>
              <span className="text-[var(--ink-muted)]">·</span>
              <button
                type="button"
                className="text-red-500 hover:underline"
                onClick={clearSchedule}
                disabled={busy}
              >
                Hapus Jadwal
              </button>
            </>
          )}
        </div>
      )}
      {!match.scheduledAt && !showScheduleEditor && !isFinished && (
        <button
          type="button"
          className="mt-2 text-xs text-[var(--accent)] hover:underline"
          onClick={() => setShowScheduleEditor(true)}
        >
          Atur Jadwal
        </button>
      )}
      {showScheduleEditor && (
        <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-3 space-y-2">
          <Label className="text-xs">Jadwal Match ({timezoneLabel})</Label>
          <div className="flex items-center gap-2">
            <Input
              type="datetime-local"
              value={scheduleInput}
              onChange={(event) => setScheduleInput(event.target.value)}
              className="flex-1"
            />
            <Button size="sm" onClick={saveSchedule} disabled={busy}>
              {busy ? "Menyimpan…" : "Simpan"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setShowScheduleEditor(false);
                setScheduleInput(epochToLocalInput(match.scheduledAt, timezoneLabel));
              }}
              disabled={busy}
            >
              Batal
            </Button>
          </div>
        </div>
      )}
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_64px] items-center gap-2">
        <span className="truncate font-semibold">
          {participants.get(match.participantAId ?? "")?.displayName ?? "TBD / BYE"}
        </span>
        <Input
          type="number"
          min={0}
          value={scoreA}
          onChange={(event) => setScoreA(Number(event.target.value))}
          disabled={busy || (isFinished ? !editing : !match.scoreCapability.canEditScore)}
          aria-label="Score participant A"
        />
        <span className="truncate font-semibold">
          {participants.get(match.participantBId ?? "")?.displayName ?? "TBD / BYE"}
        </span>
        <Input
          type="number"
          min={0}
          value={scoreB}
          onChange={(event) => setScoreB(Number(event.target.value))}
          disabled={busy || (isFinished ? !editing : !match.scoreCapability.canEditScore)}
          aria-label="Score participant B"
        />
      </div>
      {!isFinished && !match.scoreCapability.canEditScore && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          {match.scoreCapability.reason ?? "Mulai tournament terlebih dahulu untuk mengisi score."}
        </p>
      )}
      {isFinished && editing && (
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
          <Button
            size="sm"
            variant="outline"
            className="sm:flex-1"
            onClick={cancelEdit}
            disabled={busy}
          >
            Batal
          </Button>
          <Button
            size="sm"
            className="sm:flex-1"
            onClick={saveCorrection}
            disabled={busy || !match.scoreCapability.canCorrectScore}
          >
            {busy ? "Menyimpan Perubahan…" : "Simpan Perubahan"}
          </Button>
        </div>
      )}
      {isFinished && !editing && match.scoreCapability.canCorrectScore && (
        <Button
          size="sm"
          variant="outline"
          className="mt-4 w-full"
          onClick={() => setEditing(true)}
          disabled={busy}
        >
          Edit Hasil
        </Button>
      )}
      {!isFinished && match.scoreCapability.canEditScore && (
        <Button size="sm" className="mt-4 w-full" onClick={saveInitialResult} disabled={busy}>
          {busy ? "Menyimpan…" : "Simpan Hasil"}
        </Button>
      )}
    </article>
  );
}

function SettingsTab({ data, adminToken }: { data: TournamentData; adminToken: string }) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(data.tournament.name);
  const [timezone, setTimezone] = useState(data.room.timezoneLabel ?? "WIB");
  const [matchAt, setMatchAt] = useState(
    isoToLocalInput(data.room.matchAt, data.room.timezoneLabel),
  );
  const [deadlineAt, setDeadlineAt] = useState(
    isoToLocalInput(data.room.registrationDeadlineAt, data.room.timezoneLabel),
  );
  const deletePreview = useQuery(anyApi.tournaments.previewPermanentDelete, {
    adminToken,
    tournamentId: data.tournament._id as Id<"tournaments">,
  }) as
    | {
        canDelete: boolean;
        requiresCascadeConfirmation: boolean;
        blockers: string[];
        warnings: string[];
        previewToken: string;
        counts: {
          preservedRegistrations: number;
          tournamentParticipants: number;
          teamInstances: number;
          rosterMemberships: number;
          tournamentStages: number;
          tournamentMatches: number;
          results: number;
        };
        willDelete: Record<string, number>;
        preserved: Record<string, number>;
      }
    | undefined;

  async function saveSettings() {
    setBusy(true);
    try {
      await updateTournamentSettings({
        tournamentId: data.tournament._id,
        name,
        matchAt: localInputToIso(matchAt, timezone),
        registrationDeadlineAt: localInputToIso(deadlineAt, timezone),
        timezoneLabel: timezone,
      });
      toast.success("Metadata dan jadwal tournament disimpan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menyimpan metadata tournament."));
    } finally {
      setBusy(false);
    }
  }
  async function archive() {
    if (
      !window.confirm(
        "Archive tournament ini? Data room, participant, bracket, dan match tidak akan dihapus.",
      )
    )
      return;
    setBusy(true);
    try {
      await transitionTournament(data.tournament._id, "archive");
      toast.success("Tournament diarsipkan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal archive tournament."));
    } finally {
      setBusy(false);
    }
  }

  async function permanentDelete() {
    if (!deletePreview?.canDelete) return;
    const confirmation = window.prompt(
      `Hapus Tournament Instance "${data.tournament.name}"? Registration Room dan pendaftar tetap disimpan. Ketik kode room: ${data.room.roomCode}`,
    );
    if (confirmation?.trim() !== data.room.roomCode) return;
    setBusy(true);
    try {
      await deleteTournamentRoom(data.tournament._id, deletePreview.previewToken);
      toast.success("Tournament instance dihapus. Room dan registration tetap disimpan.");
      window.location.assign("/admin/tournaments");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menghapus tournament room."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <h2 className="font-semibold">Tournament Settings</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Nama tournament" className="sm:col-span-2">
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Tanggal & jam pertandingan">
            <Input
              type="datetime-local"
              value={matchAt}
              onChange={(event) => setMatchAt(event.target.value)}
            />
          </Field>
          <Field label="Deadline registration / auto-close">
            <Input
              type="datetime-local"
              value={deadlineAt}
              onChange={(event) => setDeadlineAt(event.target.value)}
            />
          </Field>
          <Field label="Zona waktu">
            <SoftSelect value={timezone} onValueChange={setTimezone}>
              <SoftSelectItem value="WIB">WIB (UTC+7)</SoftSelectItem>
              <SoftSelectItem value="WITA">WITA (UTC+8)</SoftSelectItem>
              <SoftSelectItem value="WIT">WIT (UTC+9)</SoftSelectItem>
            </SoftSelect>
          </Field>
          <div className="flex items-end">
            <Button onClick={saveSettings} disabled={busy || !name || !matchAt || !deadlineAt}>
              <Save /> Simpan Metadata & Jadwal
            </Button>
          </div>
        </div>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          {[
            ["Participant mode", data.tournament.participantMode],
            ["Team size", data.tournament.teamSize],
            ["Format preset", label(data.tournament.formatPreset)],
            ["Revision", data.tournament.revision],
            ["Room code", data.room.roomCode],
            ["Room status", data.room.status],
          ].map(([term, value]) => (
            <div key={term} className="rounded-xl bg-[var(--surface-frame)] p-3">
              <dt className="text-xs text-[var(--ink-muted)]">{term}</dt>
              <dd className="mt-1 font-semibold capitalize">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={() => void copyLink(`/room/${data.room.roomCode}`)}>
            <Clipboard /> Salin Registration Link
          </Button>
          <Button
            variant="outline"
            onClick={() => void copyLink(`/tournament/${data.tournament._id}`)}
          >
            <Clipboard /> Salin Tournament Link
          </Button>
        </div>
      </section>
      <section className="rounded-2xl border border-destructive/30 bg-[var(--surface)] p-5">
        <h2 className="font-semibold text-destructive">Danger Zone</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Archive menyimpan data. Hapus permanen hanya menghapus Tournament Instance tanpa menghapus
          Registration Room atau pendaftar.
        </p>
        {data.tournament.status !== "archived" && (
          <div className="mt-4 border-t border-[var(--line)] pt-4">
            <Button variant="destructive" onClick={archive} disabled={busy}>
              <Archive /> Archive Tournament Instance
            </Button>
          </div>
        )}
        {deletePreview?.counts && (
          <div className="mt-4 rounded-xl border border-[var(--line)] p-4 text-sm">
            <p className="font-semibold">Preview penghapusan</p>
            <p className="mt-1 font-medium">Akan dihapus</p>
            <p className="mt-1 text-[var(--ink-muted)]">
              Tournament · {deletePreview.counts.tournamentParticipants} participant ·{" "}
              {deletePreview.counts.teamInstances} team · {deletePreview.counts.rosterMemberships}{" "}
              roster member · {deletePreview.counts.tournamentStages} stage ·{" "}
              {deletePreview.counts.tournamentMatches} match
            </p>
            <p className="mt-3 font-medium">Tetap disimpan</p>
            <p className="mt-1 text-[var(--ink-muted)]">
              Registration Room · {deletePreview.preserved.registrations} pendaftar ·{" "}
              {deletePreview.preserved.memberProfiles} member profiles ·{" "}
              {deletePreview.preserved.globalTeamCatalog} global Team Catalog
            </p>
            {deletePreview.blockers.length > 0 ? (
              <p className="mt-3 text-destructive">{deletePreview.blockers[0]}</p>
            ) : (
              <Button
                variant="destructive"
                className="mt-4"
                onClick={() => void permanentDelete()}
                disabled={busy}
              >
                <Trash2 /> Hapus Permanen
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function ActivityTab({ data, adminToken }: { data: TournamentData; adminToken: string }) {
  const health = useQuery(anyApi.tournaments.healthCheck, {
    adminToken,
    tournamentId: data.tournament._id,
  }) as { status: string; issues: HealthIssue[] } | undefined;
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<Record<string, RepairReport>>({});

  async function runHealth() {
    setBusy(true);
    try {
      await getTournamentHealth(data.tournament._id);
    } finally {
      setBusy(false);
    }
  }

  async function runStageDryRun(stageId: string) {
    setBusy(true);
    try {
      const report = (await repairTournamentStage(
        data.tournament._id,
        stageId,
        true,
      )) as RepairReport;
      setReports((current) => ({ ...current, [stageId]: report }));
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal cek repair stage."));
    } finally {
      setBusy(false);
    }
  }

  async function runStageRepair(stageId: string) {
    if (
      !window.confirm(
        "Repair menghapus match premature pada stage ini dan mengembalikannya ke status configured. Lanjutkan?",
      )
    )
      return;
    setBusy(true);
    try {
      const report = (await repairTournamentStage(
        data.tournament._id,
        stageId,
        false,
      )) as RepairReport;
      setReports((current) => ({ ...current, [stageId]: report }));
      toast.success("Repair stage selesai. Generate ulang bracket setelah kualifikasi tersedia.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal repair stage."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <TournamentRecoveryPanel
        health={health}
        stages={data.stages.map((stage) => ({
          _id: stage._id,
          order: stage.order,
          name: stage.name,
          status: stage.status,
        }))}
        reports={reports}
        busy={busy}
        onRunHealth={() => void runHealth()}
        onStageDryRun={(stageId) => void runStageDryRun(stageId)}
        onStageRepair={(stageId) => void runStageRepair(stageId)}
      />
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <h2 className="font-semibold">Admin Activity</h2>
        <div className="mt-4 space-y-3">
          {data.activity.map((entry) => (
            <article key={entry._id} className="rounded-xl border border-[var(--line)] p-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <p className="font-semibold">{entry.actorLabel}</p>
                <time className="text-xs text-[var(--ink-muted)]">
                  {new Date(entry.createdAt).toLocaleString("id-ID")}
                </time>
              </div>
              <p className="mt-2 text-sm">{label(entry.action.replace("tournament.", ""))}</p>
              {(entry.before || entry.after) && (
                <p className="mt-2 break-words text-xs text-[var(--ink-muted)]">
                  {entry.before ?? "—"} → {entry.after ?? "—"}
                </p>
              )}
            </article>
          ))}
          {data.activity.length === 0 && (
            <p className="text-sm text-[var(--ink-muted)]">
              Belum ada activity untuk tournament ini.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

function Field({
  label: text,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <Label className="mb-2 block">{text}</Label>
      {children}
    </div>
  );
}

function move<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function toggleSet(current: Set<string>, value: string) {
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

function participantName(data: TournamentData, participantId?: string) {
  return (
    data.participants.find((participant) => participant._id === participantId)?.displayName ??
    "TBD / BYE"
  );
}

async function copyLink(path: string) {
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  await navigator.clipboard.writeText(url);
  toast.success("Link disalin.");
}
