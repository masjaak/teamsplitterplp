import { getVapidKeyVersion } from "../src/lib/vapid-key-version";

export type SubscribePushResult =
  | { ok: true; status: "active"; action: "created" | "updated" }
  | {
      ok: false;
      code: "UNAUTHENTICATED" | "INVALID_SUBSCRIPTION_PAYLOAD" | "SERVER_ERROR";
    };

export function isActiveSubscription(row: { isActive?: boolean }) {
  return row.isActive !== false;
}

export function getPushConfigStatus() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  const configured = Boolean(publicKey && privateKey && subject);
  return {
    configured,
    publicKey: configured ? publicKey : null,
    publicKeyConfigured: Boolean(publicKey),
    privateKeyConfigured: Boolean(privateKey),
    subjectConfigured: Boolean(subject),
    vapidKeyVersion: publicKey ? getVapidKeyVersion(publicKey) : null,
  };
}

export function buildExistingPushSubscriptionPatch(input: {
  existing: {
    clerkUserId: string;
    deviceLabel?: string;
    userAgent?: string;
    platform?: string;
    environment?: string;
    expirationTime?: number;
    previousClerkUserId?: string;
  };
  clerkUserId: string;
  p256dh: string;
  auth: string;
  deviceLabel?: string;
  userAgent?: string;
  platform?: string;
  environment?: string;
  expirationTime?: number;
  vapidKeyVersion: string;
  now: number;
}) {
  const previousClerkUserId =
    input.existing.clerkUserId !== input.clerkUserId
      ? input.existing.clerkUserId
      : input.existing.previousClerkUserId;
  return {
    clerkUserId: input.clerkUserId,
    ...(previousClerkUserId ? { previousClerkUserId } : {}),
    p256dh: input.p256dh,
    auth: input.auth,
    deviceLabel: input.deviceLabel ?? input.existing.deviceLabel,
    userAgent: input.userAgent ?? input.existing.userAgent,
    platform: input.platform ?? input.existing.platform,
    environment: input.environment ?? input.existing.environment,
    expirationTime: input.expirationTime ?? input.existing.expirationTime,
    vapidKeyVersion: input.vapidKeyVersion,
    isActive: true,
    inactiveReason: undefined,
    invalidatedAt: undefined,
    lastSeenAt: input.now,
    updatedAt: input.now,
  };
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

