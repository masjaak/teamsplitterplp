import { describe, expect, it } from "vitest";
import { normalizeAnnouncementRoute } from "./internal-announcement-route";

const productionOrigin = "https://pakloginpak.web.id";

describe("announcement internal route normalization", () => {
  it.each([
    ["/room", "/room"],
    ["/room/season-3", "/room/season-3"],
    ["/room/season-3/bracket", "/room/season-3/bracket"],
    ["https://pakloginpak.web.id/room", "/room"],
    [
      "https://pakloginpak.web.id/room/season-3?tab=teams#registered",
      "/room/season-3?tab=teams#registered",
    ],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeAnnouncementRoute(input, productionOrigin)).toBe(expected);
  });

  it.each([
    "https://evil.example/room/season-3",
    "https://pakloginpak.web.id.evil.example/room/season-3",
    "http://pakloginpak.web.id/room/season-3",
    "//pakloginpak.web.id/room/season-3",
    "https://user:pass@pakloginpak.web.id/room/season-3",
    "javascript:alert(1)",
    "data:text/html,x",
    "file:///room/season-3",
    "/room/random/extra",
    "/room/%2e%2e/admin",
    "/room/bad%2Fidentifier",
  ])("rejects unsafe or unknown target %s", (input) => {
    expect(normalizeAnnouncementRoute(input, productionOrigin)).toBeNull();
  });

  it("uses the configured development origin", () => {
    expect(
      normalizeAnnouncementRoute("http://localhost:5173/room/local-room", "http://localhost:5173"),
    ).toBe("/room/local-room");
  });
});
