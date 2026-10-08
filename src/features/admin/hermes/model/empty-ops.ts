import type { HermesOpsPeriod, HermesOpsSnapshot } from "@/lib/hermes-ops";

export function emptyOpsPeriod(): HermesOpsPeriod {
  return {
    assistant: {
      totalConversations: 0,
      uniqueMembers: 0,
      automaticallyResolved: 0,
      adminDeflectionRate: 0,
      resolutionRate: 0,
      humanHandoffs: 0,
      unresolvedHumanHandoffs: 0,
      humanHandoffRate: 0,
      unknownIntents: 0,
      repeatedQuestions: 0,
      repeatedQuestionRate: 0,
      confusedFollowups: 0,
      intentMetrics: [],
    },
    operations: {
      onboarding: {
        candidatesFound: 0,
        invitationsSent: 0,
        firstInvitations: 0,
        reminderInvitations: 0,
        waitingEligibility: 0,
        waitingToJoin: 0,
        skippedCooldown: 0,
        joined: 0,
        expired: 0,
        invitationFailures: 0,
        manualReview: 0,
        failed: 0,
      },
      joinRequests: { received: 0, autoApproved: 0, held: 0, failed: 0, pendingSynchronization: 0 },
      holdReasons: [],
      totalEvents: 0,
    },
  };
}

export function emptyOpsObservability(): HermesOpsSnapshot["observability"] {
  const period = emptyOpsPeriod();
  return {
    periods: { today: period, days7: period, days30: period },
    topIntents: [],
    needsAttention: [],
    learningSuggestions: [],
    responseQuality: {
      resolutionRate: 0,
      highestResolutionIntent: null,
      lowestResolutionIntent: null,
      repeatedQuestions: 0,
      confusedFollowups: 0,
      humanHandoffRate: 0,
    },
  };
}
