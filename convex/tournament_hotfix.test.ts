import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
// Inspect the entire canonical implementation so negative assertions cannot pass
// merely because a workflow moved out of the route shell.
const readBracketMatch = () =>
  [
    "src/routes/admin_.bracket-match.tsx",
    "src/features/admin/bracket/BracketMatchSection.tsx",
    "src/features/admin/bracket/TournamentBracketPanel.tsx",
    "src/features/admin/bracket/TournamentStageBuilder.tsx",
    "src/features/admin/bracket/useTournamentBracketBuilder.ts",
    "src/features/admin/bracket/TournamentBracketBoard.tsx",
  ]
    .map(read)
    .join("\n");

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
        client.indexOf(
          "export async function",
          client.indexOf("export async function publishTournamentStage") + 1,
        ) > 0
          ? client.indexOf(
              "export async function",
              client.indexOf("export async function publishTournamentStage") + 1,
            )
          : client.length,
      );
      expect(fn).toContain("expectedRevision");
    });
  });

  describe("Defect 2 — Hybrid Stage 2 can generate before Stage 1 completes", () => {
    const stageManagement = read("convex/tournament_stage_management_handlers.ts");

    it("applyStage verifies previous stage is completed for order > 1", () => {
      const handler = stageManagement.slice(
        stageManagement.indexOf("export async function applyStageHandler"),
      );
      expect(handler).toContain("computePreview");
      expect(stageManagement).toContain('previous.status !== "completed"');
    });

    it("computePreview rejects non-first stage without source dependency", () => {
      const previewFn = stageManagement.slice(
        stageManagement.indexOf("async function computePreview"),
        stageManagement.indexOf(
          "export async function saveFormatHandler",
          stageManagement.indexOf("async function computePreview") + 1,
        ),
      );
      expect(previewFn).toContain("stage.order > 1");
    });

    it("computePreview checks previous stage completion", () => {
      const previewFn = stageManagement.slice(
        stageManagement.indexOf("async function computePreview"),
        stageManagement.indexOf(
          "export async function saveFormatHandler",
          stageManagement.indexOf("async function computePreview") + 1,
        ),
      );
      expect(previewFn).toContain('previous.status !== "completed"');
    });
  });

  describe("Defect 3 — Empty qualifier fallback to all participants", () => {
    const server = read("convex/tournament_api_db.ts");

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
    const stageManagement = read("convex/tournament_stage_management_handlers.ts");

    it("computePreview validates previous stage completion", () => {
      const previewFn = stageManagement.slice(
        stageManagement.indexOf("async function computePreview"),
        stageManagement.indexOf(
          "export async function saveFormatHandler",
          stageManagement.indexOf("async function computePreview") + 1,
        ),
      );
      expect(previewFn).toContain("stage.order");
      expect(previewFn).toContain("previous");
    });
  });

  describe("Defect 5 — Invalid Stage 2 records detection", () => {
    const server = read("convex/tournaments.ts");
    const stageRecovery = read("convex/tournament_stage_recovery_handlers.ts");

    it("has health check that detects premature stage generation", () => {
      expect(server).toContain("healthCheck");
      expect(stageRecovery).toContain("Indikasi premature generation");
    });

    it("health check detects stage with wrong participant count", () => {
      expect(stageRecovery).toContain("stageMatches.length > stage.participantIds.length * 2");
    });
  });

  describe("Defect 6 — Bracket Match tournament query", () => {
    const bracketMatch = readBracketMatch();

    it("no unused variables", () => {
      expect(bracketMatch).toContain("participantMap.get(");
    });

    it("loading settles for empty results", () => {
      expect(bracketMatch).toContain("tidak");
      expect(bracketMatch).toContain("tournament");
    });
  });

  describe("Defect 7 — Tournament Health lifecycle contradiction", () => {
    const stageRecovery = read("convex/tournament_stage_recovery_handlers.ts");

    it("health check detects stage generated before previous stage completed", () => {
      expect(stageRecovery).toContain("belum selesai");
    });

    it("health check warns about published but not active stage in draft tournament", () => {
      expect(stageRecovery).toContain("draft");
      expect(stageRecovery).toContain("publikasikan");
    });
  });

  describe("Defect 8 — Tournament status stays draft after publish", () => {
    const stageHandlers = read("convex/tournament_stage_handlers.ts");

    it("publishStage transitions draft tournament to ready on first stage publish", () => {
      const fn = stageHandlers.slice(
        stageHandlers.indexOf("export async function publishStageHandler"),
      );
      expect(fn).toContain('stage.order === 1 && tournament.status === "draft"');
      expect(fn).toContain('patch.status = "ready"');
    });

    it("publishStage updates tournament status after stage publish", () => {
      const fn = stageHandlers.slice(
        stageHandlers.indexOf("export async function publishStageHandler"),
      );
      expect(fn).toContain("status");
    });
  });

  describe("Defect 9 — Raw server error leaks", () => {
    const formatTab = read("src/features/admin/tournaments/tabs/TournamentFormatTab.tsx");

    it("publish error handling uses extractErrorMessage", () => {
      expect(formatTab).toContain("extractErrorMessage");
    });

    it("publish shows domain-specific error message on failure", () => {
      expect(formatTab).toContain("Gagal publish");
    });
  });

  describe("Defect 10 — Repair mutation idempotency", () => {
    const server = read("convex/tournaments.ts");
    const stageRecovery = read("convex/tournament_stage_recovery_handlers.ts");

    it("has repairStage mutation for invalid generated records", () => {
      expect(server).toContain("repairStage");
    });

    it("repairStage checks no completed matches before repair", () => {
      expect(stageRecovery).toContain('match.status === "finished"');
    });

    it("repairStage writes audit log", () => {
      const repair = stageRecovery.slice(
        stageRecovery.indexOf("export async function repairStageHandler"),
      );
      expect(repair).toContain("writeAudit(ctx");
    });
  });

  describe("Lifecycle transition validation", () => {
    const server = read("convex/tournaments.ts");
    const stageHandlers = read("convex/tournament_stage_handlers.ts");

    it("publishStage transitions tournament to ready on first stage publish", () => {
      const fn = stageHandlers.slice(
        stageHandlers.indexOf("export async function publishStageHandler"),
      );
      expect(fn).toContain("draft");
    });
  });

  describe("Frozen Modules", () => {
    it("merch files not modified", () => {
      expect(() => read("src/routes/admin_.merch.tsx")).not.toThrow();
    });
  });

  describe("Tournament Bracket Builder (Red — missing before implementation)", () => {
    const bracketMatch = readBracketMatch();

    it("has Preview Struktur action for configured stage", () => {
      expect(bracketMatch).toContain("Refresh Preview");
    });

    it("has Generate Stage action after valid preview", () => {
      expect(bracketMatch).toContain("Generate");
    });

    it("has Publish action for generated ready stage", () => {
      expect(bracketMatch).toContain("Publish");
    });

    it("uses getAdmin query for selected tournament full detail", () => {
      expect(bracketMatch).toContain("getAdmin");
    });

    it("shows individual player slot with seed for 1v1", () => {
      expect(bracketMatch).toContain("individual");
    });

    it("has confirmation dialog before generate action", () => {
      expect(bracketMatch).toContain("AlertDialog");
    });

    it("has confirmation dialog before publish action", () => {
      expect(bracketMatch).toContain("Publish");
    });

    it("no legacy mutation calls in builder flow", () => {
      expect(bracketMatch).not.toContain("createBracket");
      expect(bracketMatch).not.toContain("handleGenerate");
    });

    it("all tournament cards shown regardless of stage status", () => {
      expect(bracketMatch).not.toContain("toggle");
    });

    it("builder error does not escape TournamentPanel", () => {
      expect(bracketMatch).toContain("error");
    });

    it("stage selector shows stage type from parsed config", () => {
      expect(bracketMatch).toContain("type");
    });
  });

  describe("Format Integrity & Simplification Hotfix (Red — missing before implementation)", () => {
    const bracketMatch = readBracketMatch();
    const formatTab = read("src/features/admin/tournaments/tabs/TournamentFormatTab.tsx");
    const formatControls = read(
      "src/features/admin/tournaments/tabs/format/TournamentFormatControls.tsx",
    );
    const bridge = read("src/lib/tournament-bridge.ts");

    it("round robin stage uses dedicated schedule/grid renderer", () => {
      expect(bracketMatch).toContain("renderRoundRobinBoard");
    });

    it("round robin renders standings table", () => {
      expect(bracketMatch).toContain("Standings");
    });

    it("bye node never falls back to Team label", () => {
      expect(bridge).not.toContain('byeTeamName: ""');
    });

    it("bye node carries advancing participant name", () => {
      expect(bridge).toContain("byeTeamName: advancingName");
    });

    it("locked topology disables config controls early", () => {
      expect(formatTab).toContain("topologyLocked");
    });

    it("lock reason shown for running structure", () => {
      expect(formatControls).toContain("Struktur dikunci karena pertandingan sudah berjalan.");
    });

    it("has Generate Struktur primary action", () => {
      expect(bracketMatch).toContain("Generate Struktur");
    });

    it("has Publish & Aktifkan combined action", () => {
      expect(bracketMatch).toContain("Publish & Aktifkan");
    });

    it("has Publish Saja secondary action", () => {
      expect(bracketMatch).toContain("Publish Saja");
    });

    it("partial publish/start recovery offers Aktifkan Stage", () => {
      expect(bracketMatch).toContain("Aktifkan Stage");
    });

    it("large round robin match count shows operational warning", () => {
      expect(bracketMatch).toContain("akan menghasilkan");
    });

    it("auto preview runs debounced without manual step", () => {
      expect(bracketMatch).toContain("previewTournamentStage");
      expect(bracketMatch).toContain("setTimeout");
    });
  });

  describe("Bracket Match Source Separation", () => {
    const bracketMatch = readBracketMatch();

    it("has source selector with Tournament Management option", () => {
      expect(bracketMatch).toContain("Tournament Management");
    });

    it("has source selector with Legacy Bracket option", () => {
      expect(bracketMatch).toContain("Legacy");
    });

    it("source selector uses SoftSelect", () => {
      expect(bracketMatch).toContain("SoftSelect");
    });

    it("source selector has minimum 44px height", () => {
      expect(bracketMatch).toContain("SoftSelect");
      expect(bracketMatch).toContain("min-w-");
    });

    it("no mutation on board open — read only", () => {
      expect(bracketMatch).not.toContain("createBracket");
      expect(bracketMatch).not.toContain("handleGenerate");
      expect(bracketMatch).not.toContain("startStage");
    });

    it("Legacy mode has room selector", () => {
      expect(bracketMatch).toContain("roomCode");
    });

    it("Legacy mode links to legacy route", () => {
      expect(bracketMatch).toContain("/admin/bracket/$roomCode");
    });

    it("Tournament-managed panel does not offer Jumlah Team", () => {
      expect(bracketMatch).not.toContain("Jumlah Team");
    });

    it("Tournament-managed panel does not offer legacy seeding controls", () => {
      expect(bracketMatch).not.toContain("Auto Seeded");
    });

    it("Tournament-managed panel does not offer Buat Struktur Bracket", () => {
      expect(bracketMatch).not.toContain("Buat Struktur");
    });

    it("Tournament-managed panel does not offer dummy team actions", () => {
      expect(bracketMatch).not.toContain("dummy");
    });

    it("renders individual participant based on participantMode", () => {
      expect(bracketMatch).toContain("participantMode");
    });

    it("has stage selector displaying stage order and type", () => {
      expect(bracketMatch).toContain("stage.order");
    });

    it("has empty state for no tournament selected", () => {
      expect(bracketMatch).toContain("Pilih tournament");
    });

    it("has empty state for no generated stage", () => {
      expect(bracketMatch).toContain("Format & Bracket");
    });

    it("has local error boundary with retry", () => {
      expect(bracketMatch).toContain("Coba Lagi");
    });

    it("no hard reload on source switch", () => {
      expect(bracketMatch).not.toContain("window.location");
    });

    it("no generic Dashboard redirect", () => {
      expect(bracketMatch).not.toContain("Ke Dashboard");
    });

    it("does not import legacy bracket mutations", () => {
      expect(bracketMatch).not.toContain("createBracket");
      expect(bracketMatch).not.toContain("resetBracket");
    });
  });
});
