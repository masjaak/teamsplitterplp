export const RELEASE_STEPS = [
  { name: "typecheck and Convex contract", command: "npm", args: ["run", "typecheck"] },
  { name: "unit and component tests", command: "npm", args: ["test"] },
  { name: "production build", command: "npm", args: ["run", "build"] },
  { name: "stable route structure", command: "npm", args: ["run", "check:routes"] },
  { name: "browser route smoke", command: "npm", args: ["run", "check:route-smoke"] },
  { name: "git diff validation", command: "npm", args: ["run", "check:diff"] },
];

export function runReleaseSteps(steps, execute, log = console.log) {
  for (const [index, step] of steps.entries()) {
    log(`\n[release:check ${index + 1}/${steps.length}] ${step.name}`);
    const result = execute(step);
    if (result.status !== 0) {
      throw new Error(`${step.name} failed with exit code ${result.status ?? "unknown"}`);
    }
  }
}
