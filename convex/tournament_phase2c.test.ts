import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("Phase 2C — public and player realtime bracket experience", () => {
  describe("bridge adapter", () => {
    const bridge = read("src/lib/tournament-bridge.ts");
    it("exports tournamentMatchesToBracketRows", () => {
      expect(bridge).toContain("tournamentMatchesToBracketRows");
    });
    it("exports tournamentParticipantsToPlayers", () => {
      expect(bridge).toContain("tournamentParticipantsToPlayers");
    });
    it("maps finished status correctly", () => {
      expect(bridge).toContain('"Finished"');
    });
    it("maps byes correctly", () => {
      expect(bridge).toContain('"Bye"');
    });
  });

  // The public tournament URL forwards to the room Event Hub, which owns stages, standings and bracket.
  describe("public route enhancements", () => {
    const route = read("src/routes/tournament.$tournamentId.tsx");
    const hub = read("src/features/tournament-participation/TournamentMemberBracketSection.tsx");
    it("forwards the legacy tournament URL to the room Event Hub", () => {
      expect(route).toContain('to="/room/$roomCode"');
    });
    it("hub imports BracketBoardView and the tournament bridge", () => {
      expect(hub).toContain("BracketBoardView");
      expect(hub).toContain("tournament-bridge");
    });
    it("hub has a stage selector", () => {
      expect(hub).toContain("selectedStageId");
    });
    it("hub shows standings in a scrollable region", () => {
      expect(hub).toContain("StageStandings");
      expect(hub).toContain("overflow-x-auto");
    });
    it("handles loading state", () => {
      expect(route).toContain("Memuat");
    });
    it("handles not-found state", () => {
      expect(route).toContain("belum tersedia");
    });
  });

  describe("player route", () => {
    const playerRoute = read("src/routes/tournament.$tournamentId_.player.$participantId.tsx");
    it("exists and exports Route", () => {
      expect(playerRoute).toContain("createFileRoute");
    });
    it("loads tournament data", () => {
      expect(playerRoute).toContain("getPublic");
    });
    it("shows player displayName", () => {
      expect(playerRoute).toContain("displayName");
    });
    it("shows next match", () => {
      expect(playerRoute).toContain("nextMatch");
    });
    it("shows player match history", () => {
      expect(playerRoute).toContain("matchHistory");
    });
    it("handles player not found", () => {
      expect(playerRoute).toContain("tidak ditemukan");
    });
  });

  describe("backend unchanged", () => {
    const server = read("convex/tournaments.ts");
    const projection = read("convex/tournament_public_projection.ts");
    it("still exports getPublic", () => {
      expect(server).toContain("getPublic");
    });
    it("does not expose private fields", () => {
      expect(server).not.toContain("clerkUserId");
    });
    it("public projection includes bracket connection fields", () => {
      const publicFn = projection.indexOf("export async function publicProjection");
      const nextExport = projection.indexOf("\nexport ", publicFn + 1);
      const block = projection.slice(publicFn, nextExport > publicFn ? nextExport : undefined);
      expect(block).toContain("nextMatchKey");
      expect(block).toContain("nextSlot");
      expect(block).toContain("loserNextMatchKey");
      expect(block).toContain("loserNextSlot");
    });
  });

  describe("frozen modules untouched", () => {
    it("AdminNav unchanged", () => {
      const nav = read("src/components/admin/AdminNav.tsx");
      expect(nav).toContain("AdminShell");
    });
    it("admin route delegates to the dashboard feature owner", () => {
      const admin = read("src/routes/admin.tsx");
      const dashboard = read("src/features/admin/dashboard/DashboardPage.tsx");
      expect(admin).toContain("<DashboardPage adminToken={adminToken} />");
      expect(dashboard).toContain("function TournamentWidget");
    });
  });
});
