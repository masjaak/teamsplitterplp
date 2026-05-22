import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "convex/**/*.test.ts"],
    // Convex's _generated stubs and the bundle output don't need to be tested.
    exclude: ["node_modules", "dist", "convex/_generated"],
    // Keep tests fast and deterministic.
    pool: "forks",
  },
});
