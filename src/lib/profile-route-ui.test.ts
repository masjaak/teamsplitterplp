import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const profileSrc = readFileSync(resolve(ROOT, "src/routes/profile.tsx"), "utf-8");

describe("/profile route UI", () => {
  it("does not render standalone back navigation because profile is a bottom-nav tab", () => {
    expect(profileSrc).not.toContain("<ArrowLeft");
    expect(profileSrc).not.toContain('<ArrowLeft className="h-4 w-4" /> Kembali');
  });

  it("keeps the core profile fields and edit action visible", () => {
    expect(profileSrc).toContain('label="ID MLBB"');
    expect(profileSrc).toContain("Edit profil");
  });

  it("prompts legacy members to update verification data and routes non-verified edits through submitOnboarding", () => {
    expect(profileSrc).toContain("Update data member dulu, pak.");
    expect(profileSrc).toContain("Update Data Member");
    expect(profileSrc).toContain(
      "const submitOnboarding = useMutation(api.profiles.submitOnboarding);",
    );
    expect(profileSrc).toContain('memberStatus === "verified_member"');
    expect(profileSrc).toContain("await submitOnboarding({");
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
    expect(profileSrc).toContain("api.profiles.getMyPendingProfileUpdate");
    expect(profileSrc).toContain('? { clerkUserId } : "skip"');
  });

  it("uses generated profile contracts for verification-related reads and writes", () => {
    expect(profileSrc).toContain('import { api } from "../../convex/_generated/api";');
    expect(profileSrc).toContain("useQuery(\n    api.profiles.getMyProfile,");
    expect(profileSrc).toContain("useMutation(api.profiles.updateProfile)");
    expect(profileSrc).not.toMatch(/anyApi\.profiles\./);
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
