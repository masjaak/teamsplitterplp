import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { HERMES_AGENT_ID } from "./hermesOpsModel";
import { SUPPORTED_INTENTS } from "./hermesOpsAnalytics";
import { requiredShortValue, shortValue, writeEvent } from "./hermesOpsUtils";

const INTERACTION_REPEAT_WINDOW_MS = 30 * 60 * 1000;
const MAX_PATTERN_EXAMPLES = 5;

function normalizedPattern(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "[url]")
    .replace(/\b(?:\+?62|0)\d{8,13}\b/g, "[number]")
    .replace(/[^\p{L}\p{N}\u005b\u005d ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function suggestedIntentForPattern(pattern: string): { intent: string; confidence: number } {
  if (/(request|pending|nunggu|menunggu|acc|approve|diacc|disetujui)/u.test(pattern)) {
    return { intent: "JOIN_REQUEST_PENDING", confidence: 0.86 };
  }
  if (/(link|undangan|invite|dapat|dapet|terima)/u.test(pattern)) {
    return { intent: "DID_NOT_RECEIVE_INVITE", confidence: 0.82 };
  }
  if (/(status|terdaftar|registrasi|pendaftaran|cek|check)/u.test(pattern)) {
    return { intent: "CHECK_REGISTRATION_STATUS", confidence: 0.8 };
  }
  if (/(cara|gimana|bagaimana|daftar|gabung|join|masuk)/u.test(pattern)) {
    return { intent: "HOW_TO_JOIN", confidence: 0.78 };
  }
  if (/(plp|komunitas|pak login pak)/u.test(pattern)) {
    return { intent: "GENERAL_PLP_FAQ", confidence: 0.72 };
  }
  return { intent: "UNKNOWN", confidence: 0.35 };
}

type RecordInteractionArgs = {
  interactionId: string;
  contactKey: string;
  memberId?: string;
  phoneMasked?: string;
  intent: string;
  confidence: number;
  normalizedPattern: string;
  responseStrategy: string;
  resolved?: boolean;
  humanHandoff: boolean;
  handledBy?: "BOT" | "HUMAN" | "HANDOFF";
  botReplySuppressed?: boolean;
  humanHandledAt?: number;
  botResponseAt?: number;
  aiFallbackUsed?: boolean;
  learnedPatternMatch?: boolean;
  outcomeSignal?: "positive" | "confusion";
  recordCurrent?: boolean;
};

export async function recordHermesInteraction(ctx: MutationCtx, args: RecordInteractionArgs) {
  const interactionId = requiredShortValue(args.interactionId, "interactionId");
  const contactKey = requiredShortValue(args.contactKey, "contactKey");
  const rawIntent = requiredShortValue(args.intent, "intent");
  const intent = SUPPORTED_INTENTS.includes(rawIntent as (typeof SUPPORTED_INTENTS)[number])
    ? rawIntent
    : "UNKNOWN";
  const pattern = normalizedPattern(args.normalizedPattern);
  if (!pattern) throw new ConvexError("Pola interaksi Hermes wajib diisi.");
  if (!Number.isFinite(args.confidence) || args.confidence < 0 || args.confidence > 1) {
    throw new ConvexError("Confidence Hermes tidak valid.");
  }
  const handledBy =
    args.botReplySuppressed === true
      ? "HUMAN"
      : (args.handledBy ?? (args.humanHandoff ? "HANDOFF" : "BOT"));
  const now = Date.now();
  const recent = await ctx.db
    .query("hermesChatInteractions")
    .withIndex("by_agentId_contactKey_createdAt", (q) =>
      q
        .eq("agentId", HERMES_AGENT_ID)
        .eq("contactKey", contactKey)
        .gte("createdAt", now - INTERACTION_REPEAT_WINDOW_MS),
    )
    .order("desc")
    .take(10);
  const previous = recent.find((row) => row.interactionId !== interactionId);
  if (previous && args.outcomeSignal === "positive" && previous.resolved !== true) {
    await ctx.db.patch(previous._id, {
      resolved: true,
      resolvedAt: now,
      outcomeSource: "member_acknowledgement",
    });
  }
  if (previous && args.outcomeSignal === "confusion") {
    await ctx.db.patch(previous._id, {
      resolved: false,
      repeatedQuestion: true,
      confusedFollowup: true,
      outcomeSource: "member_confusion",
    });
  }

  const existing = await ctx.db
    .query("hermesChatInteractions")
    .withIndex("by_agentId_interactionId", (q) =>
      q.eq("agentId", HERMES_AGENT_ID).eq("interactionId", interactionId),
    )
    .first();
  if (existing) return { created: false as const, interactionId, candidate: false };
  if (args.recordCurrent === false) {
    return {
      created: false as const,
      interactionId,
      candidate: false,
      outcomeUpdated: Boolean(previous),
    };
  }

  const repeatedQuestion = Boolean(
    previous && previous.intent === intent && previous.resolved !== true && intent !== "UNKNOWN",
  );
  if (repeatedQuestion) {
    await ctx.db.patch(previous!._id, {
      resolved: false,
      repeatedQuestion: true,
      confusedFollowup: previous!.confusedFollowup || false,
      outcomeSource: "repeated_intent",
    });
  }
  const resolved = args.outcomeSignal === "positive" ? true : args.resolved;
  const eventId = await ctx.db.insert("hermesChatInteractions", {
    agentId: HERMES_AGENT_ID,
    interactionId,
    contactKey,
    memberId: args.memberId ? shortValue(args.memberId, "memberId") : undefined,
    phoneMasked: args.phoneMasked ? shortValue(args.phoneMasked, "phoneMasked") : undefined,
    intent,
    confidence: args.confidence,
    normalizedPattern: pattern,
    responseStrategy: requiredShortValue(args.responseStrategy, "responseStrategy"),
    resolved,
    repeatedQuestion,
    humanHandoff: args.humanHandoff,
    confusedFollowup: args.outcomeSignal === "confusion",
    handledBy,
    botReplySuppressed: args.botReplySuppressed === true ? true : undefined,
    humanHandledAt: handledBy === "HUMAN" ? (args.humanHandledAt ?? now) : undefined,
    botResponseAt: handledBy === "BOT" ? args.botResponseAt : undefined,
    aiFallbackUsed: args.aiFallbackUsed === true ? true : undefined,
    learnedPatternMatch: args.learnedPatternMatch === true ? true : undefined,
    createdAt: now,
    resolvedAt: resolved === true ? now : undefined,
    outcomeSource: args.outcomeSignal === "positive" ? "member_acknowledgement" : undefined,
  });

  let candidate = false;
  const learningFlag = await ctx.db
    .query("hermesFeatureFlags")
    .withIndex("by_agentId_featureKey", (q) =>
      q.eq("agentId", HERMES_AGENT_ID).eq("featureKey", "chat_learning"),
    )
    .order("desc")
    .first();
  if (learningFlag?.enabled !== false && (intent === "UNKNOWN" || args.confidence < 0.75)) {
    const suggestion = suggestedIntentForPattern(pattern);
    // One candidate per suggested intent keeps related slang/typos together;
    // representativeExamples preserve the few phrases an admin needs to review.
    const patternKey = suggestion.intent;
    const patternRows = await ctx.db
      .query("hermesLearningPatterns")
      .withIndex("by_agentId_patternKey", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("patternKey", patternKey),
      )
      .take(10);
    const current = patternRows[0];
    const occurrenceCount = (current?.occurrenceCount ?? 0) + 1;
    const nextState =
      occurrenceCount >= 5 || current?.state === "CANDIDATE"
        ? "CANDIDATE"
        : (current?.state ?? "OBSERVED");
    const examples = [...new Set([...(current?.representativeExamples ?? []), pattern])].slice(
      -MAX_PATTERN_EXAMPLES,
    );
    if (current) {
      await ctx.db.patch(current._id, {
        occurrenceCount,
        representativeExamples: examples,
        state: nextState,
        lastSeenAt: now,
        updatedAt: now,
      });
      candidate = nextState === "CANDIDATE";
    } else {
      await ctx.db.insert("hermesLearningPatterns", {
        agentId: HERMES_AGENT_ID,
        patternKey,
        normalizedPattern: pattern,
        suggestedIntent: suggestion.intent,
        occurrenceCount,
        representativeExamples: examples,
        confidence: suggestion.confidence,
        state: nextState,
        firstSeenAt: now,
        lastSeenAt: now,
        updatedAt: now,
      });
      candidate = nextState === "CANDIDATE";
    }
  }
  return { created: true as const, interactionId, eventId, candidate, repeatedQuestion };
}

export async function reconcileHermesHumanReply(
  ctx: MutationCtx,
  args: { contactKey: string; handledAt: number },
) {
  const row = await ctx.db
    .query("hermesChatInteractions")
    .withIndex("by_agentId_contactKey_createdAt", (q) =>
      q
        .eq("agentId", HERMES_AGENT_ID)
        .eq("contactKey", args.contactKey)
        .lte("createdAt", args.handledAt),
    )
    .order("desc")
    .first();
  if (!row) return { updated: false as const };
  if (row.handledBy === "HUMAN" && row.botReplySuppressed === true) {
    return { updated: false as const, interactionId: row.interactionId };
  }
  await ctx.db.patch(row._id, {
    handledBy: "HUMAN",
    botReplySuppressed: true,
    humanHandledAt: args.handledAt,
    outcomeSource: "human_reply",
  });
  await writeEvent(ctx, {
    agentId: HERMES_AGENT_ID,
    eventType: "dm_human_reply_reconciled",
    category: "onboarding",
    status: "success",
    targetType: "whatsapp_dm",
    targetReference: row.phoneMasked ?? row.interactionId,
    message: "Manual human reply reconciled; automated reply suppressed.",
    createdAt: args.handledAt,
  });
  return { updated: true as const, interactionId: row.interactionId };
}
