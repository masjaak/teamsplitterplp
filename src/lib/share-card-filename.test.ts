import { describe, expect, it } from "vitest";
import { buildShareCardFilename } from "./share-card-filename";

// Pure builder for the downloaded PNG filename.
//
// Format: pak-login-pak-<nickname-slug>-<team-slug>.png
//
// Slug rules:
//   - Lowercase
//   - Spaces and non-alphanumerics → '-'
//   - Collapse repeated '-'
//   - Strip leading/trailing '-'
//   - Empty (defensive) → 'team' / 'player'
//
// Limit to a sensible total length so file managers / WhatsApp don't
// truncate or refuse the filename.

describe("buildShareCardFilename", () => {
  it("produces the canonical format", () => {
    expect(
      buildShareCardFilename({
        nickname: "DaddyMissWar",
        teamName: "Ronda Midlane",
      }),
    ).toBe("pak-login-pak-daddymisswar-ronda-midlane.png");
  });

  it("lowercases everything", () => {
    expect(buildShareCardFilename({ nickname: "EL JUMAWA", teamName: "RM" })).toBe(
      "pak-login-pak-el-jumawa-rm.png",
    );
  });

  it("collapses repeated separators", () => {
    expect(
      buildShareCardFilename({
        nickname: "John  Doe",
        teamName: "Some  Team",
      }),
    ).toBe("pak-login-pak-john-doe-some-team.png");
  });

  it("strips non-alphanumeric characters (excluding hyphen)", () => {
    expect(
      buildShareCardFilename({
        nickname: "Player_42!",
        teamName: "Team@#",
      }),
    ).toBe("pak-login-pak-player-42-team.png");
  });

  it("strips leading and trailing separators", () => {
    expect(buildShareCardFilename({ nickname: "  Foo  ", teamName: "  Bar  " })).toBe(
      "pak-login-pak-foo-bar.png",
    );
  });

  it("falls back to 'player' when nickname is empty after sanitizing", () => {
    expect(buildShareCardFilename({ nickname: "!!!", teamName: "Ronda" })).toBe(
      "pak-login-pak-player-ronda.png",
    );
  });

  it("falls back to 'team' when teamName is empty after sanitizing", () => {
    expect(buildShareCardFilename({ nickname: "DaddyMissWar", teamName: "" })).toBe(
      "pak-login-pak-daddymisswar-team.png",
    );
  });

  it("handles non-Latin / accented characters gracefully", () => {
    // We don't try to transliterate — just strip anything not [a-z0-9].
    expect(buildShareCardFilename({ nickname: "ñickñame", teamName: "tëam" })).toBe(
      "pak-login-pak-ick-ame-t-am.png",
    );
  });

  it("ends with .png", () => {
    expect(buildShareCardFilename({ nickname: "A", teamName: "B" })).toMatch(/\.png$/);
  });

  it("output is filesystem-safe (no slashes, colons, or path traversal)", () => {
    expect(
      buildShareCardFilename({
        nickname: "../../etc/passwd",
        teamName: "C:\\Users\\Public",
      }),
      // eslint-disable-next-line no-useless-escape
    ).not.toMatch(/[\/:\\]/);
  });

  it("is deterministic", () => {
    const a = buildShareCardFilename({
      nickname: "x",
      teamName: "y",
    });
    const b = buildShareCardFilename({
      nickname: "x",
      teamName: "y",
    });
    expect(a).toBe(b);
  });
});
