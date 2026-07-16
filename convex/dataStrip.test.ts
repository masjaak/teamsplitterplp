import { describe, expect, it } from "vitest";
import {
  toAdminAuditRow,
  toAdminDistributionSnapshot,
  toPublicAttendanceRow,
  toPublicDistributionSnapshot,
  toPublicPlayerRow,
  toPublicTournamentResponseRow,
  toSafeMemberPickerOption,
} from "./dataStrip";

describe("Phase 3A public data stripping", () => {
  it("public player rows omit Clerk/profile linkage fields", () => {
    const row = {
      _id: "player_1",
      name: "Pak Budi",
      nickname: "BudiJungler",
      mainRole: "Jungler",
      secondaryRole: "Roamer",
      rank: "Mythic",
      rankStars: 87,
      status: "Ready",
      isValid: true,
      createdAt: 10,
      updatedAt: 20,
      teamName: "Ronda Midlane",
      assignedRole: "Jungler",
      mood: "Santai",
      registeredTeamName: "Team Budi",
      isCaptain: true,
      clerkUserId: "user_secret",
      participationMode: "party",
      preferredTeammateProfileIds: ["profile_secret"],
      email: "budi@example.com",
      phone: "628123",
      internalNotes: "secret",
    };

    const shaped = toPublicPlayerRow(row);

    expect(shaped).toEqual({
      _id: "player_1",
      name: "BudiJungler",
      nickname: "BudiJungler",
      mainRole: "Jungler",
      secondaryRole: "Roamer",
      rank: "Mythic",
      rankStars: 87,
      status: "Ready",
      isValid: true,
      createdAt: 10,
      updatedAt: 20,
      teamName: "Ronda Midlane",
      assignedRole: "Jungler",
      mood: "Santai",
      registeredTeamName: "Team Budi",
      isCaptain: true,
    });
    expect(JSON.stringify(shaped)).not.toContain("user_secret");
    expect(JSON.stringify(shaped)).not.toContain("profile_secret");
    expect("clerkUserId" in shaped).toBe(false);
    expect("email" in shaped).toBe(false);
    expect("phone" in shaped).toBe(false);
  });

  it("public distribution snapshots omit raw members and uploader identity", () => {
    const data = JSON.stringify({
      cities: [
        {
          city: "Jakarta",
          province: "DKI Jakarta",
          count: 2,
          lat: -6.2,
          lng: 106.8,
          resolved: true,
          members: ["Private Member", { name: "Nested Member", email: "nested@example.com" }],
          profileId: "profile_secret",
        },
      ],
      provinces: [{ province: "DKI Jakarta", count: 2, auditMetadata: "secret" }],
    });
    const row = {
      _id: "snapshot_1",
      name: "Community Census",
      status: "archived",
      uploadedBy: "Admin Alice",
      uploadedAt: 30,
      totalMembers: 100,
      totalCities: 12,
      totalProvinces: 5,
      coverage: 91,
      data,
      members: '[{"email":"secret@example.com","phone":"628123","rawRow":{"A":"secret"}}]',
      createdAt: 25,
    };

    const shaped = toPublicDistributionSnapshot(row);

    expect(shaped).toEqual({
      _id: "snapshot_1",
      name: "Community Census",
      status: "archived",
      uploadedBy: "Admin",
      uploadedAt: 30,
      totalMembers: 100,
      totalCities: 12,
      totalProvinces: 5,
      coverage: 91,
      data: JSON.stringify({
        cities: [
          {
            city: "Jakarta",
            province: "DKI Jakarta",
            count: 2,
            lat: -6.2,
            lng: 106.8,
            resolved: true,
          },
        ],
        provinces: [{ province: "DKI Jakarta", count: 2 }],
      }),
      createdAt: 25,
    });
    expect("members" in shaped).toBe(false);
    expect(JSON.stringify(shaped)).not.toContain("secret@example.com");
    expect(JSON.stringify(shaped)).not.toContain("Private Member");
    expect(JSON.stringify(shaped)).not.toContain("Nested Member");
    expect(JSON.stringify(shaped)).not.toContain("profile_secret");
    expect(JSON.parse(row.data).cities[0].members).toHaveLength(2);
  });

  it("admin distribution snapshots preserve raw members for gated admin tools", () => {
    const row = {
      _id: "snapshot_1",
      name: "Community Census",
      status: "active",
      uploadedBy: "Admin Alice",
      uploadedAt: 30,
      totalMembers: 100,
      totalCities: 12,
      totalProvinces: 5,
      coverage: 91,
      data: '{"cities":[],"provinces":[]}',
      members: '[{"email":"secret@example.com"}]',
      createdAt: 25,
    };

    expect(toAdminDistributionSnapshot(row).members).toBe('[{"email":"secret@example.com"}]');
  });

  it("public RSVP and attendance rows omit private notes and Clerk ids", () => {
    const rsvp = toPublicTournamentResponseRow({
      _id: "rsvp_1",
      clerkUserId: "user_secret",
      response: "yes",
      note: "private note",
      updatedAt: 40,
    });
    const attendance = toPublicAttendanceRow({
      _id: "att_1",
      clerkUserId: "user_secret",
      status: "present",
      checkInAt: 50,
      checkInMethod: "self",
      notes: "private attendance note",
      updatedAt: 60,
    });

    expect(JSON.stringify(rsvp)).not.toContain("user_secret");
    expect(JSON.stringify(rsvp)).not.toContain("private note");
    expect("note" in rsvp).toBe(false);
    expect(JSON.stringify(attendance)).not.toContain("user_secret");
    expect(JSON.stringify(attendance)).not.toContain("private attendance note");
    expect("clerkUserId" in attendance).toBe(false);
    expect("notes" in attendance).toBe(false);
  });

  it("member picker options use a narrow member-safe allowlist", () => {
    const shaped = toSafeMemberPickerOption(
      {
        _id: "profile_1",
        clerkUserId: "user_secret",
        whatsappName: "Pak Budi",
        ingameNickname: "BudiJungler",
        avatar: "https://example.com/avatar.png",
        mainRole: "Jungle",
        currentRank: "Mythic",
        email: "secret@example.com",
        phone: "628123",
      },
      true,
    );

    expect(shaped).toEqual({
      _id: "profile_1",
      ingameNickname: "BudiJungler",
      avatar: "https://example.com/avatar.png",
      mainRole: "Jungle",
      currentRank: "Mythic",
      joinedThisTournament: true,
    });
    expect(JSON.stringify(shaped)).not.toContain("user_secret");
    expect(JSON.stringify(shaped)).not.toContain("Pak Budi");
    expect(JSON.stringify(shaped)).not.toContain("secret@example.com");
  });

  it("admin audit rows keep operational snippets only through admin projection", () => {
    const row = {
      _id: "audit_1",
      roomId: "room_1",
      action: "player.promote",
      actorLabel: "Admin Alice",
      targetType: "player",
      targetId: "player_1",
      targetLabel: "Budi",
      before: '{"status":"Cadangan"}',
      after: '{"status":"Ready"}',
      createdAt: 70,
      email: "secret@example.com",
    };

    const shaped = toAdminAuditRow(row);

    expect(shaped.before).toBe('{"status":"Cadangan"}');
    expect(shaped.after).toBe('{"status":"Ready"}');
    expect("email" in shaped).toBe(false);
  });
});
