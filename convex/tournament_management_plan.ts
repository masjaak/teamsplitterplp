import { resolveBalancedGroupSizes } from "./round_robin_grouped";
import { STAGE_TYPES } from "./tournament_management_types";
import type {
  AdvancementMode,
  FormatPreset,
  StageConfig,
  StageType,
  TournamentParticipantInput,
  TournamentStagePlan,
  TournamentStatus,
} from "./tournament_management_types";

const defaultConfig = (): StageConfig => ({
  groupCount: 1,
  bestOf: 1,
  pointsWin: 3,
  pointsLoss: 0,
});

export function normalizeStageConfig(value: unknown): StageConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaultConfig();
  return { ...defaultConfig(), ...(value as Partial<StageConfig>) };
}

function stage(
  order: number,
  type: StageType,
  source: TournamentStagePlan["source"],
  config: StageConfig,
): TournamentStagePlan {
  const label =
    type === "round_robin"
      ? config.groupCount > 1 || config.balanced
        ? "Group Stage"
        : "Round Robin"
      : type === "single_elimination"
        ? "Single Elimination"
        : "Double Elimination";
  return { order, type, name: label, status: "configured", source, config };
}

export function createPresetStages(
  preset: FormatPreset,
  options: {
    groupCount?: number;
    topN?: number;
    bestOf?: number;
    advancementMode?: AdvancementMode;
    finalStageSize?: number;
    balanced?: boolean;
    maxTeamsPerGroup?: number;
  } = {},
): TournamentStagePlan[] {
  const balanced =
    options.balanced ??
    (options.groupCount === undefined &&
      ["round_robin", "round_robin_to_single", "round_robin_to_double"].includes(preset));
  const groupCount =
    options.groupCount ??
    (balanced || preset === "round_robin_balanced"
      ? 1
      : preset === "group_to_single" || preset === "group_to_double"
        ? 2
        : 1);
  const topN = options.topN ?? (preset === "round_robin_to_double" ? 4 : 2);
  const resolvedAdvancementMode =
    options.advancementMode ?? (groupCount > 1 || balanced ? "per_group" : "overall");
  const bestOf = options.bestOf ?? 1;
  const elimination = (order: number, type: "single_elimination" | "double_elimination") =>
    stage(order, type, order === 1 ? "tournament" : "previous_stage", {
      ...defaultConfig(),
      bestOf,
      seedingMethod: order === 1 ? "manual" : "standings",
      grandFinalReset: type === "double_elimination" ? false : undefined,
    });
  const roundRobin = (followedByElimination: boolean) =>
    stage(1, "round_robin", "tournament", {
      ...defaultConfig(),
      groupCount,
      bestOf,
      balanced: balanced || undefined,
      maxTeamsPerGroup: balanced ? (options.maxTeamsPerGroup ?? 8) : undefined,
      advancement: followedByElimination
        ? {
            mode: groupCount > 1 || balanced ? resolvedAdvancementMode : "overall",
            topN,
            finalStageSize: options.finalStageSize,
          }
        : undefined,
    });

  switch (preset) {
    case "single_elimination":
      return [elimination(1, "single_elimination")];
    case "double_elimination":
      return [elimination(1, "double_elimination")];
    case "round_robin":
      return [roundRobin(false)];
    case "round_robin_balanced":
      return [
        stage(1, "round_robin", "tournament", {
          ...defaultConfig(),
          balanced: true,
          maxTeamsPerGroup: options.maxTeamsPerGroup ?? 8,
          bestOf,
        }),
      ];
    case "round_robin_to_single":
      return [roundRobin(true), elimination(2, "single_elimination")];
    case "round_robin_to_double":
      return [roundRobin(true), elimination(2, "double_elimination")];
    case "group_to_single":
      return [roundRobin(true), elimination(2, "single_elimination")];
    case "group_to_double":
      return [roundRobin(true), elimination(2, "double_elimination")];
    case "custom":
      return [roundRobin(false)];
  }
}

export function validateStagePlan(
  stages: TournamentStagePlan[],
  participantCount: number,
  options: { allowUnselectedParticipants?: boolean } = {},
): { ok: true } | { ok: false; reason: string } {
  const hasEnoughParticipants = Number.isInteger(participantCount) && participantCount >= 2;
  if (!hasEnoughParticipants && !options.allowUnselectedParticipants) {
    return { ok: false, reason: "Minimal 2 participant terpilih." };
  }
  if (stages.length < 1 || stages.length > 4) {
    return { ok: false, reason: "Gunakan 1 sampai 4 stage." };
  }
  for (let index = 0; index < stages.length; index++) {
    const current = stages[index];
    if (current.order !== index + 1) {
      return { ok: false, reason: "Urutan stage harus berurutan mulai dari 1." };
    }
    if (!STAGE_TYPES.includes(current.type)) {
      return { ok: false, reason: "Stage type belum didukung." };
    }
    if (index === 0 && current.source !== "tournament") {
      return { ok: false, reason: "Stage pertama harus memakai participant tournament." };
    }
    if (index > 0 && current.source !== "previous_stage") {
      return { ok: false, reason: "Stage lanjutan harus berasal dari stage sebelumnya." };
    }
    const config = current.config;
    const maxTeamsPerGroup = config.maxTeamsPerGroup ?? 8;
    if (config.balanced && (!Number.isInteger(maxTeamsPerGroup) || maxTeamsPerGroup < 2)) {
      return { ok: false, reason: "Maksimal team per group minimal 2." };
    }
    const balancedSizes =
      config.balanced && hasEnoughParticipants
        ? resolveBalancedGroupSizes(participantCount, maxTeamsPerGroup)
        : [];
    const effectiveGroupCount = balancedSizes.length || config.groupCount;
    if (!Number.isInteger(config.bestOf) || config.bestOf < 1 || config.bestOf % 2 === 0) {
      return { ok: false, reason: "Best-of harus bilangan ganjil positif." };
    }
    if (
      config.finalBestOf !== undefined &&
      (!Number.isInteger(config.finalBestOf) ||
        config.finalBestOf < 1 ||
        config.finalBestOf % 2 === 0)
    ) {
      return { ok: false, reason: "Final best-of harus bilangan ganjil positif." };
    }
    if (
      !Number.isInteger(config.groupCount) ||
      config.groupCount < 1 ||
      (hasEnoughParticipants &&
        (effectiveGroupCount > participantCount || participantCount < effectiveGroupCount * 2))
    ) {
      return { ok: false, reason: "Setiap group membutuhkan minimal 2 participant." };
    }
    if (current.type !== "round_robin" && config.groupCount !== 1) {
      return { ok: false, reason: "Group count hanya berlaku untuk Round Robin." };
    }
    if (config.advancement) {
      const { topN, mode } = config.advancement;
      if (!Number.isInteger(topN) || topN < 1) {
        return { ok: false, reason: "Jumlah qualifier harus bilangan positif." };
      }
      if (mode === "overall" && effectiveGroupCount > 1) {
        return { ok: false, reason: "Top N Overall hanya tersedia untuk satu group." };
      }
      const qualifierCount =
        config.advancement.finalStageSize ??
        (mode === "per_group" ? topN * effectiveGroupCount : topN);
      if (
        config.advancement.finalStageSize !== undefined &&
        (!Number.isInteger(config.advancement.finalStageSize) ||
          config.advancement.finalStageSize < 1 ||
          (hasEnoughParticipants && config.advancement.finalStageSize > participantCount))
      ) {
        return { ok: false, reason: "Ukuran Final Stage tidak valid." };
      }
      if (
        config.advancement.finalStageSize !== undefined &&
        stages[index + 1]?.type === "double_elimination" &&
        Math.log2(config.advancement.finalStageSize) % 1 !== 0
      ) {
        return { ok: false, reason: "Double Elimination membutuhkan ukuran bracket pangkat 2." };
      }
      if (
        hasEnoughParticipants &&
        config.advancement.finalStageSize === undefined &&
        qualifierCount >= participantCount
      ) {
        return { ok: false, reason: "Qualifier harus lebih sedikit dari participant stage." };
      }
      if (
        hasEnoughParticipants &&
        mode === "per_group" &&
        topN >
          Math.min(
            ...(balancedSizes.length
              ? balancedSizes
              : [
                  ...Array.from({ length: effectiveGroupCount }, () =>
                    Math.floor(participantCount / effectiveGroupCount),
                  ),
                ]),
          )
      ) {
        return { ok: false, reason: "Top N per group melebihi kapasitas group terkecil." };
      }
      if (
        hasEnoughParticipants &&
        stages[index + 1]?.type === "double_elimination" &&
        qualifierCount < 4
      ) {
        return {
          ok: false,
          reason: "Double Elimination membutuhkan minimal 4 qualifier.",
        };
      }
      if (index === stages.length - 1) {
        return { ok: false, reason: "Stage terakhir tidak memerlukan advancement rule." };
      }
    } else if (index < stages.length - 1) {
      return { ok: false, reason: "Stage sebelum stage lanjutan membutuhkan advancement rule." };
    }
  }
  return { ok: true };
}

export function groupLabel(index: number): string {
  let value = index + 1;
  let label = "";
  while (value > 0) {
    value--;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
}

export function resolveQualifierSlots(groupSizes: number[], finalStageSize: number): number[] {
  if (
    groupSizes.length === 0 ||
    groupSizes.some((size) => !Number.isInteger(size) || size < 0) ||
    !Number.isInteger(finalStageSize) ||
    finalStageSize < 1 ||
    finalStageSize > groupSizes.reduce((sum, size) => sum + size, 0)
  ) {
    throw new Error("Ukuran qualifier group tidak valid.");
  }
  const slots = groupSizes.map(() => 0);
  for (let remaining = finalStageSize; remaining > 0; remaining--) {
    const candidate = slots
      .map((slot, index) => ({ index, slot, size: groupSizes[index] }))
      .filter(({ slot, size }) => slot < size)
      .sort((a, b) => a.slot - b.slot || b.size - a.size || a.index - b.index)[0];
    if (!candidate) throw new Error("Qualifier melebihi kapasitas group.");
    slots[candidate.index]++;
  }
  return slots;
}
