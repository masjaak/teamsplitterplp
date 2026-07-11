import { describe, expect, it } from "vitest";
import {
  initialRegistrationCompatibilityState,
  transitionRegistrationCompatibility,
} from "./registration-client-compatibility";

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
});
