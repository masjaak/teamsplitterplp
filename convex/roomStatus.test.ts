import { describe, expect, it } from "vitest";
import { isActiveRoomStatus } from "./roomStatus";

describe("active Room lifecycle", () => {
  it.each([
    ["Open", true],
    ["Closed", true],
    ["Finished", false],
    ["Archived", false],
    ["Unknown", false],
  ])("classifies %s explicitly", (status, active) => {
    expect(isActiveRoomStatus(status)).toBe(active);
  });
});
