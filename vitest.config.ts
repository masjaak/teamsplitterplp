import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    testTimeout: Number(process.env.PLP_TEST_TIMEOUT_MS ?? 5_000),
    projects: [
      {
        extends: true,
        test: {
          name: "convex-integration",
          include: ["convex/integration/**/*.test.ts"],
          environment: "edge-runtime",
          pool: "forks",
        },
      },
      {
        extends: true,
        test: {
          name: "default",
          environment: "node",
          include: [
            "src/**/*.test.{ts,tsx}",
            "server/**/*.test.ts",
            "convex/**/*.test.ts",
            "scripts/**/*.test.ts",
            "cloudflare/**/*.test.ts",
            "supabase/runtime/**/*.test.ts",
          ],
          exclude: ["node_modules", "dist", "convex/_generated", "convex/integration/**"],
          // Keep tests fast and deterministic.
          pool: "forks",
        },
      },
    ],
  },
});
