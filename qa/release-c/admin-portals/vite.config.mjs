import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../../", import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: root + "public",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      {
        find: "@/lib/tournaments",
        replacement: root + "qa/release-c/admin-portals/fixture-api.ts",
      },
      { find: "@", replacement: root + "src" },
    ],
  },
  server: { fs: { allow: [root] } },
});
