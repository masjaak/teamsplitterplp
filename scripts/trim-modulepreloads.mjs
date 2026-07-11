import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const outDir = join(process.cwd(), "dist", "client");

async function htmlFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return htmlFiles(full);
      if (entry.isFile() && entry.name.endsWith(".html")) return [full];
      return [];
    }),
  );
  return files.flat();
}

const files = await htmlFiles(outDir);
let removed = 0;

for (const file of files) {
  const html = await readFile(file, "utf8");
  const next = html.replace(
    /<link\s+rel="modulepreload"\s+href="[^"]+"\s*\/>/g,
    () => {
      removed += 1;
      return "";
    },
  );
  if (next !== html) await writeFile(file, next);
}

console.log(`trim-modulepreloads: removed ${removed} modulepreload link(s)`);
