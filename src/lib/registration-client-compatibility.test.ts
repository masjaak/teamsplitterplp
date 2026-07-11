import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  initialRegistrationCompatibilityState,
  transitionRegistrationCompatibility,
} from "./registration-client-compatibility";
import { shouldReloadForPwaUpdate } from "./pwa-update-manager";

describe("registration client compatibility state machine", () => {
  it("requires an app update for a legacy contract error and preserves the room route", () => {
    const state = transitionRegistrationCompatibility(initialRegistrationCompatibilityState, {
      type: "registration_rejected",
      errorCode: "CLIENT_UPDATE_REQUIRED",
      roomPath: "/room/compat-room",
    });

    expect(state).toEqual({
      status: "legacy_client_update_required",
      roomPath: "/room/compat-room",
      shouldCheckForUpdate: true,
    });
  });

  it("keeps ordinary domain errors local and never requests a worker update", () => {
    const state = transitionRegistrationCompatibility(initialRegistrationCompatibilityState, {
      type: "registration_rejected",
      errorCode: "ROOM_FULL",
      roomPath: "/room/compat-room",
    });

    expect(state).toEqual({
      status: "registration_rejected",
      roomPath: "/room/compat-room",
      shouldCheckForUpdate: false,
    });
  });

  it("rejects submit transitions without a trusted room route", () => {
    expect(() =>
      transitionRegistrationCompatibility(initialRegistrationCompatibilityState, {
        type: "submit_requested",
        roomPath: "",
      }),
    ).toThrow("room route");
  });

  it("allows one service-worker reload and blocks the guarded repeat", () => {
    expect(shouldReloadForPwaUpdate({ alreadyReloaded: false, hasWaitingWorker: true })).toBe(true);
    expect(shouldReloadForPwaUpdate({ alreadyReloaded: true, hasWaitingWorker: true })).toBe(false);
    expect(shouldReloadForPwaUpdate({ alreadyReloaded: false, hasWaitingWorker: false })).toBe(
      false,
    );
  });

  it("keeps the current frontend wrapper on the generated room-aware mutation", () => {
    const source = readFileSync(resolve(__dirname, "players.ts"), "utf8");
    const wrapper = source.slice(
      source.indexOf("export async function insertPlayerToRoom"),
      source.indexOf("export async function countValidPlayersByRoom"),
    );
    expect(wrapper).toContain("api.players.submitPlayerToRoom");
    expect(wrapper).toContain("roomCode,");
    expect(wrapper).toContain('getDomainErrorCode(error) === "CLIENT_UPDATE_REQUIRED"');
    expect(wrapper).toContain("requestPwaUpdateForRegistration()");
  });
});
