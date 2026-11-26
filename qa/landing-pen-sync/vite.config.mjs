import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));

export default defineConfig({
  root,
  plugins: [react(), tailwindcss()],
  cacheDir: resolve(root, "node_modules/.vite-landing-qa"),
  resolve: { alias: { "@": resolve(root, "src") } },
  server: { host: "127.0.0.1", port: 5181, strictPort: true },
});
