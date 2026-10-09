import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const rootOwners = [
  "src/routes/__root.tsx",
  "src/components/root/RootApp.tsx",
  "src/components/root/RootShell.tsx",
  "src/components/root/RootRouteFallbacks.tsx",
  "src/components/root/AuthFlowComponents.tsx",
  "src/components/root/SignedInWithProfileGate.tsx",
  "src/components/root/MemberAccessScreens.tsx",
];

export const rootApplicationSource = rootOwners
  .map((path) => readFileSync(resolve(repositoryRoot, path), "utf8"))
  .join("\n");
