import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { profileFormSource } from "../features/profile-form/__tests__/profile-form-source";
import { rootApplicationSource } from "./__tests__/root-source";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const root = rootApplicationSource;
const callback = read("../routes/auth-callback.tsx");
const appLaunch = read("../routes/app-launch.tsx");
const onboarding = read("../features/onboarding/CompleteProfilePage.tsx");
const signedInGate = read("../components/root/SignedInWithProfileGate.tsx");
const profileForm = profileFormSource;

describe("auth redirect ownership", () => {
  it("keeps callback and app-launch ownership out of the root gate", () => {
    expect(root).toContain("isAuthCallbackRoute");
    expect(root).toContain("isAppLaunchRoute");
    expect(root).not.toContain("window.location.replace");
  });

  it("gives callback final navigation to one guarded router replacement", () => {
    expect(callback).toContain("attemptedDestination");
    expect(callback).toContain("router.navigate({");
    expect(callback).toContain("replace: true");
    expect(callback).not.toContain("window.location.replace");
    expect(callback).not.toContain("window.location.reload");
  });

  it("preserves the Stage 2 app-launch navigation owner", () => {
    expect(appLaunch).toContain("attemptedDestination");
    expect(appLaunch).toContain("router.navigate({");
    expect(appLaunch).not.toContain("location.replace");
  });

  it("gives onboarding success navigation to its route without a document reload", () => {
    expect(onboarding).toContain("router.navigate({");
    expect(onboarding).toContain("replace: true");
    expect(onboarding).not.toContain("window.location.replace");
  });

  it("guards onboarding submission inside the handler as well as in the button", () => {
    expect(profileForm).toContain("submitInFlight.current");
    expect(profileForm).toContain("disabled={submitting}");
  });

  it("records the signed-in subject through the explicit DEV Supabase path without sending a Clerk ID", () => {
    expect(signedInGate).toContain("isSupabaseDevSignedUserSeenEnabled(memberProfileEnv)");
    expect(signedInGate).toContain(
      "upsertSignedUserSeenInSupabaseDev(memberProfileEnv, signedUser, () => getToken())",
    );
    expect(signedInGate).toContain("upsertSignedUserSeen({");
    expect(signedInGate).not.toContain("clerkUserId: user.id");
  });
});
