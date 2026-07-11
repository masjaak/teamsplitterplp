// Focused client-contract state machine for room registration.
//
// Invalid transition: `submit_requested` without a `/room/<code>` route.
// Side effects (worker update/reload) remain outside this pure reducer.

export type RegistrationCompatibilityState =
  | {
      status: "checking_client_contract" | "current_client_supported";
      roomPath: string | null;
      shouldCheckForUpdate: false;
    }
  | {
      status: "legacy_client_update_required";
      roomPath: string;
      shouldCheckForUpdate: true;
    }
  | {
      status: "registration_rejected";
      roomPath: string;
      shouldCheckForUpdate: false;
    }
  | {
      status: "submitting";
      roomPath: string;
      shouldCheckForUpdate: false;
    };

export type RegistrationCompatibilityEvent =
  | { type: "client_contract_detected"; roomPath: string }
  | { type: "submit_requested"; roomPath: string }
  | { type: "registration_rejected"; roomPath: string; errorCode?: string };

export const initialRegistrationCompatibilityState: RegistrationCompatibilityState = {
  status: "checking_client_contract",
  roomPath: null,
  shouldCheckForUpdate: false,
};

function requireRoomPath(roomPath: string): string {
  if (!/^\/room\/[^/]+/.test(roomPath)) {
    throw new Error("Registration requires a trusted room route.");
  }
  return roomPath;
}

export function transitionRegistrationCompatibility(
  _state: RegistrationCompatibilityState,
  event: RegistrationCompatibilityEvent,
): RegistrationCompatibilityState {
  const roomPath = requireRoomPath(event.roomPath);
  if (event.type === "client_contract_detected") {
    return { status: "current_client_supported", roomPath, shouldCheckForUpdate: false };
  }
  if (event.type === "submit_requested") {
    return { status: "submitting", roomPath, shouldCheckForUpdate: false };
  }
  if (event.errorCode === "CLIENT_UPDATE_REQUIRED") {
    return { status: "legacy_client_update_required", roomPath, shouldCheckForUpdate: true };
  }
  return { status: "registration_rejected", roomPath, shouldCheckForUpdate: false };
}
