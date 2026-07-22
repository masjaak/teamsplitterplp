import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const inboxPath = "src/routes/inbox.tsx";
const detailPath = "src/routes/inbox.$notificationId.tsx";
const inviteResolverPath = "src/routes/community-invite.$notificationId.tsx";

describe("member Notification Inbox routes", () => {
  it("provides official list and detail routes", () => {
    expect(existsSync(inboxPath)).toBe(true);
    expect(existsSync(detailPath)).toBe(true);
    expect(existsSync(inviteResolverPath)).toBe(true);
  });

  it("keeps every required list lifecycle local and explicit", () => {
    const source = readFileSync(inboxPath, "utf8");
    for (const contract of [
      "Belum ada notifikasi.",
      "Notifikasi penting dari Pak Login Pak akan tersimpan di sini.",
      "Inbox belum berhasil dimuat.",
      "Periksa koneksi lalu coba lagi.",
      "Coba Lagi",
      "loading_more",
      "load_more_error",
      "complete",
    ]) {
      expect(source).toContain(contract);
    }
    expect(source).toContain("mergeNotificationItems");
    expect(source).toContain("formatNotificationDateTimeWib");
  });

  it("marks detail read once and routes community invites through a secure internal tab", () => {
    const source = readFileSync(detailPath, "utf8");
    expect(source).toContain("markReadStarted");
    expect(source).toContain("recordInviteOpened");
    expect(source).toContain("getInviteState");
    expect(source).toContain("/community-invite/");
    expect(source).toContain('target="_blank"');
    expect(source).toContain("useEffect");
    expect(source).toContain("resolveNotificationAction");
    expect(source).toContain("Notifikasi tidak tersedia.");
    expect(source).not.toContain("window.location");
    expect(source).not.toContain("chat.whatsapp.com");

    const resolver = readFileSync(inviteResolverPath, "utf8");
    expect(resolver).toContain("resolveInvite");
    expect(resolver).toContain("window.location.replace");
    expect(resolver).not.toContain("chat.whatsapp.com");
  });
});
