// Isolated visual harness for the member redesign. Not part of the app build:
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
      { find: "@clerk/tanstack-react-start", replacement: fx("clerk.ts") },
      { find: "@/lib/admin-auth", replacement: fx("admin-auth.ts") },
      // src/lib modules import the admin session relatively (session lifecycle, mutations).
      { find: /^\.\/admin-auth$/, replacement: fx("admin-auth.ts") },
      { find: "@", replacement: src },
    ],
  },
  server: { port: 5199, strictPort: true, fs: { allow: ["../.."] } },
});
