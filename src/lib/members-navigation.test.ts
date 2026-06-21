import { describe, expect, it } from "vitest";
import { getMembersBackNavigationState } from "./members-navigation";

describe("getMembersBackNavigationState", () => {
  it("moves to browser back when a previous history entry exists", () => {
    expect(getMembersBackNavigationState(2)).toBe("can_go_back");
  });

  it("falls back home when /members is the first browser entry", () => {
    expect(getMembersBackNavigationState(1)).toBe("fallback_home");
    expect(getMembersBackNavigationState(0)).toBe("fallback_home");
  });
});
