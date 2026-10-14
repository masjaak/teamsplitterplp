export function validateVercelBuildEnvironment(env?: Record<string, string | undefined>): {
  environment: "staging" | "production" | "local";
};
