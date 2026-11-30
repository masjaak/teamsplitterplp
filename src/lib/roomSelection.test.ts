import { describe, expect, it } from "vitest";
import { nextSelectedRoomId } from "./roomSelection";

const rooms = [
  { id: "old-open", roomCode: "old", status: "Open" },
  { id: "arch", roomCode: "arch", status: "Archived" },
];

describe("nextSelectedRoomId", () => {
  it("keeps a just-created room selected while the room list catches up", () => {
    expect(nextSelectedRoomId({ rooms, selectedRoomId: "new", pendingRoomId: "new" })).toBe("new");
  });
  it("keeps a valid selection", () => {
    expect(nextSelectedRoomId({ rooms, selectedRoomId: "arch" })).toBe("arch");
  });
  it("falls back to an active room when the selection disappeared", () => {
    expect(nextSelectedRoomId({ rooms, selectedRoomId: "gone" })).toBe("old-open");
  });
  it("prefers the requested room code", () => {
    expect(nextSelectedRoomId({ rooms, selectedRoomId: "old-open", requested: "arch" })).toBe(
      "arch",
    );
  });
});
