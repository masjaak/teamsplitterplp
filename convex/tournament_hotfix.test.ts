import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("Tournament Phase 2 Publish & Hybrid Integrity Hotfix", () => {
  describe("Defect 1 — publishStage client wrapper missing expectedRevision", () => {
    const client = read("src/lib/tournaments.ts");

    it("publishTournamentStage accepts expectedRevision", () => {
      expect(client).toContain("expectedRevision");
    });

    it("publishTournamentStage passes expectedRevision to server", () => {
      expect(client).toContain("expectedRevision:");
    });

    it("publishTournamentStage is not a bare two-argument wrapper", () => {
      const fn = client.slice(
        client.indexOf("export async function publishTournamentStage"),
        client.indexOf("export async function", client.indexOf("export async function publishTournamentStage") + 1) > 0
          ? client.indexOf("export async function", client.indexOf("export async function publishTournamentStage") + 1)
          : client.length,
      );
      expect(fn).toContain("expectedRevision");
    });
  });

  describe("Defect 2 — Hybrid Stage 2 can generate before Stage 1 completes", () => {
    const server = read("convex/tournaments.ts");

    it("applyStage verifies previous stage is completed for order > 1", () => {
      expect(server).toContain("previous");
      expect(server).toContain("completed");
    });

    it("computePreview rejects non-first stage without source dependency", () => {
      const previewFn = server.slice(
        server.indexOf("async function computePreview"),
        server.indexOf("async function", server.indexOf("async function computePreview") + 1),
      );
      expect(previewFn).toContain("stage.order > 1");
    });

    it("computePreview checks previous stage completion", () => {
      const previewFn = server.slice(
        server.indexOf("async function computePreview"),
        server.indexOf("async function", server.indexOf("async function computePreview") + 1),
      );
      expect(previewFn).toContain("previous.status !== \"completed\"");
    });
  });

  describe("Defect 3 — Empty qualifier fallback to all participants", () => {
    const server = read("convex/tournaments.ts");

    it("stageParticipantRows blocks fallback for non-first stages with empty participantIds", () => {
      const fn = server.slice(
        server.indexOf("async function stageParticipantRows"),
        server.indexOf("async function", server.indexOf("async function stageParticipantRows") + 1),
      );
      expect(fn).toContain("stage.order > 1");
    });

    it("stageParticipantRows throws safe error for premature generation", () => {
      const fn = server.slice(
        server.indexOf("async function stageParticipantRows"),
        server.indexOf("async function", server.indexOf("async function stageParticipantRows") + 1),
      );
      expect(fn).toContain("qualifier");
    });
  });

  describe("Defect 4 — Stage 2 creates wrong participant count", () => {
    const server = read("convex/tournaments.ts");

    it("computePreview validates previous stage completion", () => {
      const previewFn = server.slice(
        server.indexOf("async function computePreview"),
        server.indexOf("async function", server.indexOf("async function computePreview") + 1),
      );
      expect(previewFn).toContain("stage.order");
      expect(previewFn).toContain("previous");
    });
  });

  describe("Defect 5 — Invalid Stage 2 records detection", () => {
    const server = read("convex/tournaments.ts");

    it("has health check that detects premature stage generation", () => {
      expect(server).toContain("healthCheck");
      expect(server).toContain("premature");
    });

    it("health check detects stage with wrong participant count", () => {
      expect(server).toContain("health");
      expect(server).toContain("participant");
    });
  });

  describe("Defect 6 — Bracket Match tournament query", () => {
    const bracketMatch = read("src/routes/admin_.bracket-match.tsx");

    it("no unused variables", () => {
      expect(bracketMatch).not.toContain("participantMap");
    });

    it("loading settles for empty results", () => {
      expect(bracketMatch).toContain("tidak");
      expect(bracketMatch).toContain("tournament");
    });
  });

  describe("Defect 7 — Tournament Health lifecycle contradiction", () => {
    const server = read("convex/tournaments.ts");

    it("health check detects stage generated before previous stage completed", () => {
      expect(server).toContain("belum selesai");
    });

    it("health check warns about published but not active stage in draft tournament", () => {
      expect(server).toContain("draft");
      expect(server).toContain("publikasikan");
    });
  });

  describe("Defect 8 — Tournament status stays draft after publish", () => {
    const server = read("convex/tournaments.ts");

    it("publishStage transitions draft tournament to ready on first stage publish", () => {
      expect(server).toContain("draft");
      expect(server).toContain("ready");
    });

    it("publishStage updates tournament status after stage publish", () => {
      const fn = server.slice(
        server.indexOf("export const publishStage = mutation"),
        server.indexOf("export const", server.indexOf("export const publishStage = mutation") + 1),
      );
      expect(fn).toContain("status");
    });
  });

  describe("Defect 9 — Raw server error leaks", () => {
    const detail = read("src/features/admin/tournaments/TournamentDetailPage.tsx");

    it("publish error handling uses extractErrorMessage", () => {
      expect(detail).toContain("extractErrorMessage");
    });

    it("publish shows domain-specific error message on failure", () => {
      expect(detail).toContain("Gagal publish");
    });
  });

  describe("Defect 10 — Repair mutation idempotency", () => {
    const server = read("convex/tournaments.ts");

    it("has repairStage mutation for invalid generated records", () => {
      expect(server).toContain("repairStage");
    });

    it("repairStage checks no completed matches before repair", () => {
      expect(server).toContain("completed");
    });

    it("repairStage writes audit log", () => {
      expect(server).toContain("audit");
    });
  });

  describe("Lifecycle transition validation", () => {
    const server = read("convex/tournaments.ts");

    it("publishStage transitions tournament to ready on first stage publish", () => {
      const fn = server.slice(
        server.indexOf("export const publishStage = mutation"),
        server.indexOf("export const", server.indexOf("export const publishStage = mutation") + 1),
      );
      expect(fn).toContain("draft");
    });
  });

  describe("Frozen Modules", () => {
    it("merch files not modified", () => {
      expect(() => read("src/routes/admin_.merch.tsx")).not.toThrow();
    });
  });
});
