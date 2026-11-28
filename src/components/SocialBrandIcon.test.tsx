/** @vitest-environment happy-dom */

import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { socialPlatformLabel, SocialBrandLink } from "./SocialBrandIcon";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("SocialBrandLink", () => {
  it.each([
    ["instagram", "Instagram"],
    ["TikTok", "TikTok"],
    ["youtube", "YouTube"],
    ["Threads", "Threads"],
    ["discord", "Discord"],
    ["facebook", "Facebook"],
    ["x", "X"],
    ["twitter", "X"],
    ["whatsapp", "WhatsApp"],
  ])("labels %s as %s", (platform, label) => {
    expect(socialPlatformLabel(platform)).toBe(label);
  });

  it("renders a labelled, safe external icon link with a brand glyph", () => {
    const { getByRole } = render(
      <SocialBrandLink platform="tiktok" url="https://www.tiktok.com/@x" />,
    );
    const a = getByRole("link", { name: "TikTok Pak Login Pak" });
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a.querySelector("svg")).not.toBeNull();
    expect(a.textContent).toBe("");
  });

  it("keeps unknown configured platforms with a readable label", () => {
    const { getByRole } = render(
      <SocialBrandLink platform="Mastodon" url="https://example.social/@x" />,
    );
    expect(
      getByRole("link", { name: "Mastodon Pak Login Pak" }).querySelector("svg"),
    ).not.toBeNull();
  });

  it("is used by the public footer and member Home, without text links or separators", () => {
    const footer = read("../features/landing/PublicChrome.tsx");
    const home = read("./home/HomeSupportingSections.tsx");
    expect(footer).toContain("<SocialBrandLink");
    expect(home).toContain("<SocialBrandLink");
    expect(home).not.toContain(" · ");
  });

  it("drops the duplicate 'Masuk PLP Apps' link under Gabung Komunitas", () => {
    expect(read("../features/landing/LandingSections.tsx")).not.toContain("plp-closing-login");
  });
});
