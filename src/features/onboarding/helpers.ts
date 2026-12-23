import { DEFAULT_AUTHENTICATED_APP_ROUTE, resolveAuthenticatedAppRedirect } from "@/lib/auth-view";
import type { ProfileFormValues } from "@/components/ProfileForm";

export function normalizeClaimReason(
  reason: string,
): "email" | "mlbbId" | "username" | "nickname" | "manual" {
  if (reason === "email" || reason === "mlbbId" || reason === "username" || reason === "nickname")
    return reason;
  return "manual";
}

export function getSafeRedirectTo() {
  if (typeof window === "undefined") return DEFAULT_AUTHENTICATED_APP_ROUTE;
  return resolveAuthenticatedAppRedirect(
    new URLSearchParams(window.location.search).get("redirectTo"),
  );
}

/** Fields every profile submission sends; blank optional answers are left out. */
export function toOnboardingPayload(clerkUserId: string, values: ProfileFormValues) {
  return {
    clerkUserId,
    displayName: values.displayName,
    plpUsername: values.plpUsername || undefined,
    discordUsername: values.discordUsername || undefined,
    whatsappName: values.whatsappName,
    ingameNickname: values.ingameNickname,
    mobileLegendId: values.mobileLegendId,
    mlbbServer: values.mlbbServer || undefined,
    mlbbId: values.mlbbId,
    mlbbServerId: values.mlbbServerId || undefined,
    mainRole: values.mainRole,
    secondaryRole: values.secondaryRole || undefined,
    currentRank: values.currentRank,
    currentRankStars: values.currentRankStars,
    usualPlayTime: values.usualPlayTime,
    province: values.province,
    cityOrRegency: values.cityOrRegency,
    district: values.district || undefined,
    alreadyJoinedCommunityGroup: values.alreadyJoinedCommunityGroup,
    referralName: values.referralName || undefined,
    reasonToJoin: values.reasonToJoin,
    cultureConsent: values.cultureConsent,
    notificationConsent: values.notificationConsent,
    registrationMode: values.registrationMode,
    allowNotifications: values.allowNotifications,
  };
}
