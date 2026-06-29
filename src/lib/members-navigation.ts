export type MembersBackNavigationState = "can_go_back" | "fallback_home";

const FIRST_BROWSER_ENTRY_LENGTH = 1;

/**
 * /members back navigation state machine:
 * event `tap_back` transitions to browser history when a previous entry exists,
 * otherwise it falls back to the member home tab.
 */
export function getMembersBackNavigationState(historyLength: number): MembersBackNavigationState {
  return historyLength > FIRST_BROWSER_ENTRY_LENGTH ? "can_go_back" : "fallback_home";
}
