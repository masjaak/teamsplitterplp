// Auth/onboarding scenarios. ?state=onboarding → no profile yet (create mode);
// ?state=onboarding-claim → claim candidates; ?state=onboarding-found → auto-link.
const row = {
  _id: "row1",
  displayName: "Nama disamarkan",
  plpUsername: null,
  mlbbNickname: "Nickname MLBB",
  mlbbId: "12345678",
  role: "Mid",
  rank: "Mythic",
  emailMasked: "p***@example.com",
  status: "active",
};
export function applyScenario(f: Record<string, unknown>, scenario: string) {
  if (!scenario.startsWith("onboarding")) return;
  f["profiles:getMyProfile"] = null;
  f["memberLink:getMyMemberLinkStatus"] =
    scenario === "onboarding-claim"
      ? { state: "claim_candidates", candidates: [row] }
      : scenario === "onboarding-found"
        ? {
            state: "auto_link_available",
            autoLinkRow: row,
            matchReason: "email",
            confidence: "high",
          }
        : { state: "manual_profile" };
}
