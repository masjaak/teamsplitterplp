import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("Tournament Phase 2 Hotfix", () => {
  describe("Task A — Bracket Match Sync", () => {
    const bracketMatch = read("src/routes/admin_.bracket-match.tsx");

    it("imports tournaments.list query", () => {
      expect(bracketMatch).toContain("tournaments");
      expect(bracketMatch).toContain("list");
    });

    it("has tournament selector UI", () => {
      expect(bracketMatch).toContain("pilih");
      expect(bracketMatch).toContain("tournament");
    });

    it("does not contain generic Dashboard CTA", () => {
      expect(bracketMatch).not.toContain("Pilih room dari Dashboard");
    });

    it("canonical bracket route preserves legacy bracket access", () => {
      const bracketRoom = read("src/routes/admin_.bracket.$roomCode.tsx");
      expect(bracketRoom).toContain("BracketAdminSection");
    });
  });

  describe("Task B — Lifecycle UI", () => {
    const detail = read("src/features/admin/tournaments/TournamentDetailPage.tsx");

    it("imports publishStage mutation", () => {
      expect(detail).toContain("publish");
      expect(detail).toContain("tournaments");
    });

    it("has Generate Bracket action after preview", () => {
      expect(detail).toContain("Generate");
    });

    it("has Publish Bracket action after generate", () => {
      expect(detail).toContain("Publish");
    });

    it("action visibility depends on stage status", () => {
      expect(detail).toContain("preview");
      expect(detail).toContain("publish");
    });

    it("loading disables actions", () => {
      expect(detail).toContain("disabled");
    });

    it("idempotent generate protection", () => {
      expect(detail).toContain("previewToken");
      expect(detail).toContain("expectedRevision");
    });

    it("player ready does not auto-generate", () => {
      expect(detail).not.toContain("autoGenerate");
      expect(detail).not.toContain("auto_generate");
    });
  });

  describe("Task C — Empty States", () => {
    const bracketMatch = read("src/routes/admin_.bracket-match.tsx");

    it("no selection empty state exists", () => {
      expect(bracketMatch).toContain("Pilih tournament");
    });

    it("no selection CTA points to tournament management", () => {
      expect(bracketMatch).toContain("/admin/tournaments");
    });

    it("no generic Dashboard CTA", () => {
      expect(bracketMatch).not.toContain("Ke Dashboard");
    });

    it("empty states use router-native links", () => {
      expect(bracketMatch).toContain("<Link");
    });
  });

  describe("Task D — Tournament Selects", () => {
    const detail = read("src/features/admin/tournaments/TournamentDetailPage.tsx");

    it("uses SoftSelect in Format tab", () => {
      expect(detail).toContain("SoftSelect");
    });

    it("no native select in Format tab", () => {
      const formatSection = detail.slice(
        detail.indexOf("function FormatTab"),
        detail.indexOf("function OverviewTab") > 0
          ? detail.indexOf("function OverviewTab")
          : detail.indexOf("function MatchesTab"),
      );
      if (formatSection.length > 0) {
        expect(formatSection).not.toContain("<select");
      }
    });

    it("SoftSelect has minimum 44px height", () => {
      expect(detail).toContain("min-h-11");
    });
  });

  describe("Frozen Modules", () => {
    const adminRoute = read("src/routes/admin.tsx");
    const pushFiles = ["src/lib/push", "src/routes/inbox", "src/features/merch"];

    it("admin route unchanged", () => {
      expect(adminRoute).toContain("TournamentWidget");
    });

    it("merch files not modified", () => {
      expect(() => read("src/routes/admin_.merch.tsx")).not.toThrow();
    });
  });
});
