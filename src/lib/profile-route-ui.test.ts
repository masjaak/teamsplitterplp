import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const profileRouteSrc = readFileSync(resolve(ROOT, "src/routes/profile.tsx"), "utf-8");
const profileSrc = readFileSync(resolve(ROOT, "src/features/profile/ProfilePage.tsx"), "utf-8");
const profileStatusSrc = readFileSync(
  resolve(ROOT, "src/features/profile/ProfileStatusSections.tsx"),
  "utf-8",
);

describe("/profile route UI", () => {
  it("keeps the route shell thin and delegates to the profile feature", () => {
    expect(profileRouteSrc.split("\n").length).toBeLessThanOrEqual(250);
    expect(profileRouteSrc).toContain('createFileRoute("/profile")');
    expect(profileRouteSrc).toContain("component: ProfilePage");
  });

  it("does not render standalone back navigation because profile is a bottom-nav tab", () => {
    expect(profileSrc).not.toContain("<ArrowLeft");
    expect(profileSrc).not.toContain('<ArrowLeft className="h-4 w-4" /> Kembali');
  });

  it("keeps the core profile fields and edit action visible", () => {
    expect(profileSrc).toContain('label="ID MLBB"');
    expect(profileSrc).toContain('label="Nomor WhatsApp Grup"');
    expect(profileSrc).toContain("formatMlbbIdentity");
    expect(profileSrc).toContain("Edit profil");
  });

  it("prompts legacy members to update verification data and supports both staged profile update backends", () => {
    expect(profileSrc).toContain("Update data member dulu, pak.");
    expect(profileSrc).toContain("Update Data Member");
    expect(profileSrc).toContain(
      "const submitOnboarding = useMutation(anyApi.profiles.submitOnboarding);",
    );
    expect(profileSrc).toContain('memberStatus === "verified_member"');
    expect(profileSrc).toContain("useSupabaseProfileUpdates");
    expect(profileSrc).toContain("updateMemberProfileInSupabaseDev");
    expect(profileSrc).toContain("submitPublicReviewInSupabaseDev");
    expect(profileSrc).toContain("isSupabaseDevPublicReviewsEnabled");
    expect(profileSrc).toContain("submitOnboarding({");
    expect(profileSrc).toContain("...onboardingProfile");
  });

  it("renders the completion CTA when no profile exists instead of a dead-end empty state", () => {
    expect(profileSrc).toContain(
      '<Link to="/complete-profile" className="soft-button-secondary mt-4 inline-flex">',
    );
    expect(profileSrc).not.toContain("Profil belum dibuat.");
  });

  it("wraps the optional pending profile update query so a missing Convex function cannot crash /profile", () => {
    expect(profileSrc).toContain("<PendingProfileUpdateStatusNotice");
    expect(profileSrc).toContain("fallback={");
    expect(profileStatusSrc).toContain("anyApi.profiles.getMyPendingProfileUpdate");
    expect(profileStatusSrc).toContain('? { clerkUserId } : "skip"');
  });

  it("keeps member-link and admin-help queries outside the core route path so optional failures stay non-fatal", () => {
    expect(profileSrc).not.toContain("const memberLinkStatus = useQuery(");
    expect(profileSrc).toContain(
      "<RouteErrorBoundary fallback={<ProfileAdminHelpCardFallback />}>",
    );
    expect(profileSrc).toContain("<MemberLinkCard");
  });

  it("does not expose raw Clerk user IDs in the profile header fallback", () => {
    expect(profileSrc).not.toContain("?? user.id");
    expect(profileSrc).toContain(
      'const accountLabel = user.primaryEmailAddress?.emailAddress ?? "Akun login aktif";',
    );
  });
});
