export const RELEASE_STEPS = [
  { name: "typecheck and Convex contract", command: "npm", args: ["run", "typecheck"] },
  { name: "unit and component tests", command: "npm", args: ["test", "--", "--maxWorkers=2"] },
  { name: "production build", command: "npm", args: ["run", "build:production"] },
  {
    name: "built public artifact contract",
    command: "npm",
    args: ["run", "check:public-artifact"],
  },
  {
    name: "desktop and mobile public visual contract",
    command: "npm",
    args: ["run", "check:public-visual"],
  },
  { name: "Hermes-only build isolation", command: "npm", args: ["run", "check:hermes-isolation"] },
  { name: "stable route structure", command: "npm", args: ["run", "check:routes"] },
  { name: "browser route smoke", command: "npm", args: ["run", "check:route-smoke"] },
  { name: "git diff validation", command: "npm", args: ["run", "check:diff"] },
  { name: "production release guard", command: "npm", args: ["run", "release:guard"] },
];

export function releaseStepEnvironment(step, env) {
  if (step.name !== "unit and component tests") return env;
  return Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith("VITE_")));
}

export function runReleaseSteps(steps, execute, log = console.log) {
  for (const [index, step] of steps.entries()) {
    log(`\n[release:check ${index + 1}/${steps.length}] ${step.name}`);
    const result = execute(step);
    if (result.status !== 0) {
      throw new Error(`${step.name} failed with exit code ${result.status ?? "unknown"}`);
    }
  }
}
