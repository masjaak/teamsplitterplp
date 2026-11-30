import { defineConfig, mergeConfig } from "vite";
import base from "../../member-redesign/vite.config";
import { fileURLToPath } from "node:url";
export default mergeConfig(
  base,
  defineConfig({
    root: fileURLToPath(new URL(".", import.meta.url)),
    server: { port: 5202, fs: { allow: [fileURLToPath(new URL("../../..", import.meta.url))] } },
  }),
);
