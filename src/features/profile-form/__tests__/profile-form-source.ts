import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

export const profileFormSource = [
  read("../../../components/ProfileForm.tsx"),
  read("../ProfileForm.tsx"),
  read("../ProfileFormAboutFields.tsx"),
  read("../ProfileFormCommunityFields.tsx"),
  read("../ProfileFormReviewStep.tsx"),
  read("../ProfileFormControls.tsx"),
  read("../OnboardingProgress.tsx"),
  read("../model.ts"),
].join("\n");
