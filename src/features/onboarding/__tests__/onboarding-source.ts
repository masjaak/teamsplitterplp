import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

export const onboardingSource = [
  read("../../../routes/complete-profile.tsx"),
  read("../CompleteProfilePage.tsx"),
  read("../OnboardingFlow.tsx"),
  read("../EligibilityStep.tsx"),
  read("../OnboardingSuccess.tsx"),
  read("../OnboardingMemberCards.tsx"),
  read("../helpers.ts"),
  read("../types.ts"),
]
  .join("\n");
