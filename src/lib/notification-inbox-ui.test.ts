import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const inboxPath = "src/routes/inbox.tsx";
const detailPath = "src/routes/inbox_.$notificationId.tsx";
const inviteResolverPath = "src/routes/community-invite.$notificationId.tsx";

describe("member Notification Inbox routes", () => {
  it("provides official list and detail routes", () => {
    expect(existsSync(inboxPath)).toBe(true);
    expect(existsSync(detailPath)).toBe(true);
    expect(existsSync(inviteResolverPath)).toBe(true);
  });

  it("keeps the detail route outside the list route so it renders its own page", () => {
    const tree = readFileSync("src/routeTree.gen.ts", "utf8");
    const detailStart = tree.indexOf("const InboxNotificationIdRoute =");
    const detailEnd = tree.indexOf("\nconst ", detailStart + 1);
    const detailRegistration = tree.slice(detailStart, detailEnd === -1 ? undefined : detailEnd);
    expect(detailRegistration).toContain("getParentRoute: () => rootRouteImport");
    expect(detailRegistration).not.toContain("getParentRoute: () => InboxRoute");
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
      "useConvexAuth",
      "useConvexConnectionState",
      "Menyambungkan kembali Inbox",
      "Sesi sedang diperbarui",
    ]) {
      expect(source).toContain(contract);
    }
    expect(source).toContain("mergeNotificationItems");
    expect(source).toContain("formatNotificationDateTimeWib");
    expect(source).toContain("convexAuthenticated");
    expect(source).toContain("key={`inbox-");
    expect(source).toContain("invalidRowCount");
    expect(source).toContain("NotificationCard");
    expect(source).toContain("Pesan ini tidak dapat ditampilkan.");
  });

  it("uses one accessible full-card Inbox link for every notification action", () => {
    const source = readFileSync(inboxPath, "utf8");
    const cardList = source.slice(source.indexOf("<ul"), source.indexOf("</ul>"));
    expect(source).toContain('to="/inbox/$notificationId"');
    expect(source).toContain("params={{ notificationId: notification.notificationId }}");
    // V01.3 plain-list row (styles/member/inbox-status.css): 44px target + visible focus outline.
    expect(source).toContain("plp-m-inbox-row");
    expect(source).toContain("Belum dibaca");
    expect(cardList).not.toContain("onClick");
  });

  it("marks each detail navigation read once and routes community invites through a secure internal tab", () => {
    const source = readFileSync(detailPath, "utf8");
    expect(source).toContain("markReadStartedFor");
    expect(source).toContain("recordInviteOpened");
    expect(source).toContain("getInviteState");
    expect(source).toContain("/community-invite/");
    expect(source).toContain('target="_blank"');
    expect(source).toContain("useEffect");
    expect(source).toContain("resolveNotificationAction");
    expect(source).toContain("Notifikasi Tidak Tersedia");
    expect(source).toContain("Pesan ini sudah kedaluwarsa atau tidak lagi tersedia.");
    expect(source).not.toContain("window.location");
    expect(source).not.toContain("chat.whatsapp.com");

    const resolver = readFileSync(inviteResolverPath, "utf8");
    expect(resolver).toContain("resolveInvite");
    expect(resolver).toContain("window.location.replace");
    expect(resolver).not.toContain("chat.whatsapp.com");
  });

  it("renders canonical safe actions and isolated attachments only on the detail route", () => {
    const source = readFileSync(detailPath, "utf8");
    for (const contract of [
      "getMineDetail",
      "resolveNotificationDetailState",
      "parseNotificationAction",
      "parseNotificationAttachments",
      "NotificationAction",
      "NotificationAttachments",
      "resolveAttachment",
      "Lampiran tidak dapat dibuka.",
      "Pesan sudah kedaluwarsa",
      'rel="noopener noreferrer"',
      "action.hostname",
      "attachment.hostname",
      "plp-m-break",
    ]) {
      expect(source).toContain(contract);
    }
    expect(source).toContain("<RouteErrorBoundary");
    expect(source).toContain("to={action.target as never}");
    expect(source).not.toContain("dangerouslySetInnerHTML");
  });

  it("keeps join claim UI server-owned, explicit, and separate from member approval", () => {
    const source = readFileSync(detailPath, "utf8");
    for (const contract of [
      "getMyJoinClaim",
      "submitMyJoinClaim",
      "Buka Grup WhatsApp",
      "Saya Sudah Bergabung",
      "Sudah bergabung ke grup?",
      "Status bergabungmu akan diajukan ke admin untuk dikonfirmasi.",
      "Batal",
      "Ajukan Sudah Bergabung",
      "Menunggu Konfirmasi Admin",
      "Bergabung Dikonfirmasi",
      "Klaim Belum Dikonfirmasi",
      "Kirim Ulang Klaim",
      "Klaim ini tidak langsung mengubah status akun.",
      "AlertDialog",
      "aria-live",
      "plp-m-btn",
    ]) {
      expect(source).toContain(contract);
    }
    expect(source).not.toContain("Approve Member");
    expect(source).not.toContain("chat.whatsapp.com");
  });
});
