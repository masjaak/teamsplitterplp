import { createRuntimeNodeAdapter } from "../server/runtime_adapter.ts";
import { runtimeDatabaseConfiguration } from "../server/runtime_config.ts";
import process from "node:process";

export default createRuntimeNodeAdapter({
  databaseUrl: () => {
    const configuration = runtimeDatabaseConfiguration(process.env);
    return "url" in configuration ? configuration.url : undefined;
  },
  configurationError: () => {
    const configuration = runtimeDatabaseConfiguration(process.env);
    if ("error" in configuration) return configuration.error;
    if (!(process.env.PLP_CLERK_JWT_ISSUER ?? process.env.CLERK_JWT_ISSUER_DOMAIN))
      return "Runtime JWT issuer is not configured.";
    return undefined;
  },
  // The bundle resolves convex/ extensionless imports that Node ESM cannot load directly.
  runtime: async (request) =>
    (await (await import("../server/neon_runtime.bundle.mjs")).getNeonRuntime()).handler(request),
});
