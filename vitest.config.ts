import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: [
      "src/**/*.test.{ts,tsx}",
      "convex/**/*.test.ts",
      "scripts/**/*.test.ts",
    ],
    // Convex's _generated stubs and the bundle output don't need to be tested.
    exclude: ["node_modules", "dist", "convex/_generated"],
    // Keep tests fast and deterministic.
    pool: "forks",
  },
});
