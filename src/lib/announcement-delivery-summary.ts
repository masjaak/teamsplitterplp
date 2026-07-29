type InboxRecipient = {
  pushDeliveryStatus?: string;
  pushSubscriptionsFound?: number;
};

type DeviceDelivery = {
  status: string;
  failureCategory?: string;
  attemptCount: number;
  nextRetryAt?: number;
};

const transient = new Set([
  "network_provider",
  "unknown_retryable",
  "temporarily_failed",
  "rate_limited",
  "server_error",
]);

export function summarizeAnnouncementDelivery(input: {
  inboxRecipients: InboxRecipient[];
  deviceDeliveries: DeviceDelivery[];
  now?: number;
}) {
  const now = input.now ?? Date.now();
  const sentCount = input.deviceDeliveries.filter((row) => row.status === "sent").length;
  const invalidEndpointCount = input.deviceDeliveries.filter(
    (row) =>
      row.status === "subscription_expired" ||
      row.failureCategory === "subscription_expired" ||
      row.failureCategory === "invalid_subscription",
  ).length;
  const configIncidentCount = input.deviceDeliveries.filter(
    (row) => row.failureCategory === "vapid_auth",
  ).length;
  const temporaryFailureCount = input.deviceDeliveries.filter(
    (row) => row.status === "failed" && transient.has(row.failureCategory ?? ""),
  ).length;
  const retrying = input.deviceDeliveries.some(
    (row) => row.status === "queued" || (row.nextRetryAt ?? 0) > now,
  );
  const technicalFailures = invalidEndpointCount + configIncidentCount + temporaryFailureCount;

  return {
    inboxRecipientCount: input.inboxRecipients.length,
    pushReadyMemberCount: input.inboxRecipients.filter(
      (row) => (row.pushSubscriptionsFound ?? 0) > 0,
    ).length,
    profilesWithoutSubscription: input.inboxRecipients.filter(
      (row) => row.pushDeliveryStatus === "no_subscription",
    ).length,
    deviceAttemptCount: input.deviceDeliveries.length,
    sentCount,
    invalidEndpointCount,
    temporaryFailureCount,
    configIncidentCount,
    permanentFailureCount: invalidEndpointCount,
    retryCount: input.deviceDeliveries.reduce(
      (total, row) => total + Math.max(0, row.attemptCount - 1),
      0,
    ),
    operationState: retrying
      ? ("retrying" as const)
      : technicalFailures === 0
        ? ("completed" as const)
        : sentCount > 0
          ? ("partial_failed" as const)
          : ("failed" as const),
  };
}
