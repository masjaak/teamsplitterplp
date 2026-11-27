// Auth/onboarding variant of the harness (port 5198): Clerk form stubs via clerk-auth.ts.
// it has its own Vite root and swaps auth/data modules for synthetic fixtures.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const src = fileURLToPath(new URL("../../src", import.meta.url));
const fx = (f: string) => fileURLToPath(new URL(`./fixtures/${f}`, import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: fileURLToPath(new URL("../../public", import.meta.url)),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: "convex/react", replacement: fx("convex-react.ts") },
      { find: "@clerk/tanstack-react-start", replacement: fx("clerk-auth.ts") },
      { find: "@", replacement: src },
    ],
  },
  server: { port: 5198, strictPort: true, fs: { allow: ["../.."] } },
});
