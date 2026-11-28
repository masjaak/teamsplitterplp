import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLP_OG_IMAGE, plpOgImageMeta } from "./og-image";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("PLP social share image", () => {
  it("is the versioned hero key visual served from public/", () => {
    expect(PLP_OG_IMAGE.url).toBe("https://pakloginpak.web.id/images/og-pakloginpak-hero-v3.jpg");
    const file = readFileSync(
      new URL("../../public/images/og-pakloginpak-hero-v3.jpg", import.meta.url),
    );
    // JPEG SOF0/SOF2 frame: height and width are big-endian at offset +5/+7.
    let i = 2;
    while (i < file.length && !(file[i] === 0xff && (file[i + 1] === 0xc0 || file[i + 1] === 0xc2)))
      i += 2 + file.readUInt16BE(i + 2);
    expect([file.readUInt16BE(i + 7), file.readUInt16BE(i + 5)]).toEqual([1200, 630]);
    expect(file.length).toBeLessThan(500_000);
  });

  it("emits a complete, single set of image tags", () => {
    const tags = plpOgImageMeta("Alt text");
    const keys = tags.map((t) => ("property" in t ? t.property : t.name));
    expect(keys).toEqual([
      "og:image",
      "og:image:secure_url",
      "og:image:type",
      "og:image:width",
      "og:image:height",
      "og:image:alt",
      "twitter:card",
      "twitter:image",
      "twitter:image:alt",
    ]);
    expect(tags.find((t) => "name" in t && t.name === "twitter:card")?.content).toBe(
      "summary_large_image",
    );
  });

  it("is used by the root defaults and the homepage, with no stale image", () => {
    for (const route of ["../routes/__root.tsx", "../routes/index.tsx"]) {
      const src = read(route);
      expect(src).toContain("plpOgImageMeta(");
      expect(src).not.toMatch(/og-image\.png|og-pakloginpak\.png/);
    }
  });
});
