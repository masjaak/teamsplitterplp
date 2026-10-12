import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
const local = (name: string) => fileURLToPath(new URL(name, import.meta.url));
export default defineConfig({
  root: local("."),
  publicDir: local("../../public"),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      {
        find: /^(?:@\/lib\/convex|\.\/convex)$/,
        replacement: local("./fixture-client.ts"),
      },
      { find: "convex/react", replacement: local("./fixture-react.ts") },
      { find: "@clerk/tanstack-react-start", replacement: local("./fixture-clerk.tsx") },
      { find: "@tanstack/react-router", replacement: local("./fixture-router.ts") },
      { find: "@", replacement: local("../../src") },
    ],
    dedupe: ["react", "react-dom"],
  },
  server: {
    host: "127.0.0.1",
    port: 4175,
    strictPort: true,
    fs: { allow: [local("../.."), local("../../../teamsplitterplp-hermes-release/node_modules")] },
  },
});
