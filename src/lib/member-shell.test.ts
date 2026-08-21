import { describe, expect, it } from "vitest";
import { resolveMemberTab } from "./member-shell";

describe("resolveMemberTab — shell routing contract", () => {
  it("resolves primary member tab routes", () => {
    expect(resolveMemberTab("/home")).toBe("home");
    expect(resolveMemberTab("/jadwal")).toBe("room");
    expect(resolveMemberTab("/room")).toBe("room");
    expect(resolveMemberTab("/map")).toBe("map");
    expect(resolveMemberTab("/history")).toBe("history");
    expect(resolveMemberTab("/profile")).toBe("profile");
    expect(resolveMemberTab("/inbox")).toBe("inbox");
  });

  it("resolves sub-routes under member tabs", () => {
    expect(resolveMemberTab("/home/subpath")).toBe("home");
    expect(resolveMemberTab("/room/ABC123")).toBe("room");
    expect(resolveMemberTab("/inbox/archived")).toBe("inbox");
  });

  it("resolves flat notification detail route (/inbox_/$notificationId) to inbox tab", () => {
    expect(resolveMemberTab("/inbox_/n_123456")).toBe("inbox");
    expect(resolveMemberTab("/inbox_/any-id-here")).toBe("inbox");
  });

  it("returns null for non-shell routes", () => {
    expect(resolveMemberTab("/admin")).toBeNull();
    expect(resolveMemberTab("/merch")).toBeNull();
    expect(resolveMemberTab("/sign-in")).toBeNull();
    expect(resolveMemberTab("/complete-profile")).toBeNull();
  });
});
