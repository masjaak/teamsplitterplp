import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { toast } from "sonner";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { Button } from "@/components/ui/button";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { canRequestStagePreview } from "@/lib/tournament-format";
import {
  applyTournamentStage,
  confirmTournamentAdvancement,
  previewTournamentAdvancement,
  previewTournamentStage,
  publishTournamentStage,
  saveTournamentFormat,
  startTournamentStage,
  updateTournamentGroupAssignments,
} from "@/lib/tournaments";
import { TournamentActivityTab } from "./tabs/TournamentActivityTab";
import { TournamentMatchesTab } from "./tabs/TournamentMatchesTab";
import { TournamentOverviewTab } from "./tabs/TournamentOverviewTab";
import { TournamentParticipantsTab } from "./tabs/TournamentParticipantsTab";
import { TournamentSettingsTab } from "./tabs/TournamentSettingsTab";
import { TournamentLifecycleHeader } from "./components/TournamentLifecycleHeader";
import { TournamentBracketPreview } from "./tabs/format/TournamentBracketPreview";
import { TournamentFormatControls } from "./tabs/format/TournamentFormatControls";
import { TournamentGroupReview } from "./tabs/format/TournamentGroupReview";
import { TournamentQualifierReview } from "./tabs/format/TournamentQualifierReview";
import { TournamentStageTimeline } from "./tabs/format/TournamentStageTimeline";
import type { TournamentGroupPreview } from "./tabs/format/model";
import type { TournamentData } from "./model/types";

export type TournamentTab =
  | "overview"
  | "participants"
  | "format"
  | "matches"
  | "settings"
  | "activity";

const TABS: Array<{ key: TournamentTab; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "participants", label: "Participants" },
  { key: "format", label: "Format & Bracket" },
  { key: "matches", label: "Matches" },
  { key: "settings", label: "Settings" },
  { key: "activity", label: "Activity" },
];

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
        <TournamentLifecycleHeader data={data} />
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

        {tab === "overview" && <TournamentOverviewTab data={data} />}
        {tab === "participants" && <TournamentParticipantsTab data={data} />}
        {tab === "format" && <FormatTab data={data} adminToken={adminToken} />}
        {tab === "matches" && <TournamentMatchesTab data={data} />}
        {tab === "settings" && <TournamentSettingsTab data={data} adminToken={adminToken} />}
        {tab === "activity" && <TournamentActivityTab data={data} adminToken={adminToken} />}
      </div>
    </AdminShell>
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
  const groupPreview = useMemo<TournamentGroupPreview[]>(() => {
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
      <TournamentFormatControls
        draft={{
          preset,
          setPreset,
          groupCount,
          setGroupCount,
          topN,
          setTopN,
          setAdvancementMode,
          bestOf,
          setBestOf,
          seedingMethod,
          setSeedingMethod,
          thirdPlace,
          setThirdPlace,
          finalBestOf,
          setFinalBestOf,
          finalStageSize,
          setFinalStageSize,
          customTypes,
          setCustomTypes,
        }}
        summary={{
          balancedGroups,
          derivedGroupCount,
          effectiveAdvancementMode,
          draftHasAdvancement,
          finalStageOptions,
          effectiveFinalStageSize,
          selectedCount,
          groupSizes,
          expectedRoundRobinMatches,
          expectedQualifierCount,
          expectedPlayoffByes,
          maxTeamsPerGroup,
          formatDirty,
          canPreview: Boolean(stageToPreview),
        }}
        groupCount={groupCount}
        busy={busy}
        locked={topologyLocked}
        onPreview={() => void runPreview()}
        onSave={() => void save()}
      />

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

      {groupEditStage && (
        <TournamentGroupReview
          participants={selectedParticipants}
          stage={groupEditStage}
          groups={groupPreview}
          assignmentLabel={groupAssignmentLabel}
          locked={groupEditLocked}
          busy={busy}
          onMove={(participantId, group) => void moveParticipant(participantId, group)}
        />
      )}

      <TournamentStageTimeline
        data={data}
        busy={busy}
        onGenerate={(stageId) => void generateBracket(stageId)}
        onPublish={(stageId) => void publishBracket(stageId)}
        onStart={(stageId) => void startTournamentStage(data.tournament._id, stageId)}
      />

      <TournamentBracketPreview
        data={data}
        stage={stageToPreview}
        preview={preview}
        busy={busy}
        onApply={() => void apply()}
      />

      {completedRoundRobin && (
        <TournamentQualifierReview
          data={data}
          stage={completedRoundRobin}
          advancement={advancement}
          busy={busy}
          seedingMethod={seedingMethod}
          manualQualifiers={manualQualifiers}
          setManualQualifiers={setManualQualifiers}
          manualSeedOrder={manualSeedOrder}
          setManualSeedOrder={setManualSeedOrder}
          onPreview={() => void previewAdvancement()}
          onConfirm={() => void confirmAdvancement()}
        />
      )}
    </div>
  );
}
