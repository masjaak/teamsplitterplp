import { describe, expect, it } from "vitest";
import { filterPublicActiveRooms } from "./communityStats";
import { projectAnnouncementForPublicHome } from "./push";

describe("deleted room public references", () => {
  it("keeps valid active rooms and hides archived rooms from the home active-room set", () => {
    const rooms = filterPublicActiveRooms([
      { roomCode: "ARCH", title: "Archived", status: "Archived", createdAt: 300 },
      { roomCode: "OLD", title: "Old Open", status: "Open", createdAt: 100 },
      { roomCode: "NEW", title: "New Closed", status: "Closed", createdAt: 200 },
    ]);

    expect(rooms.map((room) => room.roomCode)).toEqual(["NEW", "OLD"]);
  });

  it("removes Buka link target when an announcement points at a deleted room", () => {
    const projected = projectAnnouncementForPublicHome(
      {
        _id: "announcement-1",
        title: "MABAR TEST",
        body: "SKUY JOIN BUAT COBA FITUR BARU",
        link: "/room/deleted-room",
        sentAt: 123,
      },
      [{ roomCode: "live-room" }],
    );

    expect(projected).toMatchObject({
      title: "MABAR TEST",
      link: undefined,
      linkUnavailable: true,
    });
  });

  it("keeps announcement links when the room still exists", () => {
    const projected = projectAnnouncementForPublicHome(
      {
        _id: "announcement-1",
        title: "Valid Room",
        body: "Masuk room valid.",
        link: "https://pakloginpak.com/room/MABAR1?from=announcement",
        sentAt: 123,
      },
      [{ roomCode: "mabar1" }],
    );

    expect(projected.link).toBe("https://pakloginpak.com/room/MABAR1?from=announcement");
    expect(projected.linkUnavailable).toBe(false);
  });

  it("renders announcements without room links safely", () => {
    const projected = projectAnnouncementForPublicHome(
      {
        _id: "announcement-1",
        title: "General Info",
        body: "Info tanpa link room.",
        sentAt: 123,
      },
      [],
    );

    expect(projected.link).toBeUndefined();
    expect(projected.linkUnavailable).toBe(false);
  });
});
