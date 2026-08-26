export const COMMUNITY_CONSENT_ERROR = "Centang persetujuan kultur PLP terlebih dahulu.";
export const NOTIFICATION_CONSENT_ERROR = "Centang persetujuan notifikasi terlebih dahulu.";

export function hasRequiredOnboardingConsents(
  communityRulesAccepted: boolean,
  notificationConsent: boolean,
): boolean {
  return communityRulesAccepted && notificationConsent;
}

export function getMissingOnboardingConsentMessages(
  communityRulesAccepted: boolean,
  notificationConsent: boolean,
): string[] {
  return [
    communityRulesAccepted ? null : COMMUNITY_CONSENT_ERROR,
    notificationConsent ? null : NOTIFICATION_CONSENT_ERROR,
  ].filter((message): message is string => message !== null);
}
