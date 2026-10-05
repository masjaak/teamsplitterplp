import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pushActions = readFileSync("convex/pushActions.ts", "utf8");
const notificationActions = readFileSync("convex/notificationActions.ts", "utf8");
const attendanceActions = readFileSync("convex/attendanceActions.ts", "utf8");
const adminAnnouncements = [
  "src/features/admin/announcements/AnnouncementsPanel.tsx",
  "src/features/admin/announcements/types.ts",
].map((path) => readFileSync(path, "utf8")).join("\n");

function exportedSection(source: string, name: string, nextMarker?: string) {
  const start = source.indexOf(`export const ${name}`);
  const end = nextMarker ? source.indexOf(nextMarker, start) : source.length;
  return source.slice(start, end < 0 ? source.length : end);
}

describe("production notification producers are Inbox-first", () => {
  it("routes admin announcements through the canonical notification commit", () => {
    const broadcast = exportedSection(pushActions, "sendPushToAllMembers");
    expect(broadcast).toContain("_internalCreateAnnouncement");
    expect(broadcast).not.toContain("notificationActions.deliverNotification");
    expect(broadcast).not.toContain("_internalListAllSubscriptions");
    expect(broadcast).not.toContain("sendOne(");
    expect(broadcast).not.toContain("webpush.sendNotification");
  });

  it("routes Room reminders through deterministic Inbox creation", () => {
    expect(attendanceActions).toContain("_internalGetRsvpYesRecipients");
    expect(attendanceActions).toContain("room-reminder:");
    expect(attendanceActions).toContain("notifications._internalCreate");
    expect(attendanceActions).not.toContain("webpush");
    expect(attendanceActions).not.toContain("sendNotification");
  });

  it("adapts the existing admin self-test to persistent controlled delivery", () => {
    const selfTest = exportedSection(
      pushActions,
      "sendAdminTestPushToSelf",
      "// ---------------------------------------------------------------------------\n// Admin broadcast",
    );
    expect(selfTest).toContain("_internalCreateAdminTestNotification");
    expect(selfTest).toContain("requireCurrentClerkUserId");
    expect(selfTest).toContain("currentDeviceEndpoint");
    expect(selfTest).toContain("title");
    expect(selfTest).toContain("body");
    expect(selfTest).toContain("imageStorageId");
    expect(selfTest).not.toContain("sendOne(");
    expect(adminAnnouncements).toContain("inboxCreated");
    expect(adminAnnouncements).toContain("pushQueued");
    expect(adminAnnouncements).toContain("subscriptionsFound");
    expect(adminAnnouncements).toContain("title: title.trim()");
    expect(adminAnnouncements).toContain("body: body.trim()");
    expect(adminAnnouncements).toContain("imageStorageId");
  });

  it("schedules transient retries for only the failing subscription", () => {
    expect(notificationActions).toContain("currentDeviceEndpoint: subscription.endpoint");
    expect(notificationActions).toContain("currentDeviceOnly: true");
  });
});
