// Synthetic Inbox / status fixtures. Harness only — never imported by the app.
const DAY = 86_400_000;
const now = Date.UTC(2026, 10, 27, 9, 0);
const row = (i: number, extra: Record<string, unknown> = {}) => ({
  notificationId: `notif_fixture_${String(i).padStart(4, "0")}`,
  type: "announcement",
  title: `Pengumuman komunitas ${i}`,
  bodyPreview: "Info jadwal mabar dan turnamen minggu ini. Isi disamarkan untuk fixture.",
  priority: "normal",
  actionType: "none",
  actionReference: null,
  createdAt: now - i * DAY,
  readAt: now - i * DAY + 1000,
  expiresAt: null,
  ...extra,
});

const page = {
  page: [
    row(1, { title: "Room Perang Bintang dibuka", type: "room", priority: "high", readAt: null }),
    row(2, { readAt: null }),
    row(3, { type: "verification", title: "Status member diperbarui" }),
    row(4),
  ],
  isDone: false,
  continueCursor: "cursor-1",
};

const detail = {
  state: "ready",
  notification: {
    ...row(1, {
      title: "Room Perang Bintang dibuka",
      type: "room",
      priority: "high",
      readAt: null,
    }),
    body: "Pendaftaran room Perang Bintang sudah dibuka.\nCek detail room dan daftar sebelum kuota penuh.",
    action: null,
    actionUnavailable: false,
    attachments: [],
    imageUrl: null,
    accessTier: "verified_member",
  },
};

export default {
  "notifications:listMine": page,
  "notifications:getMineDetail": detail,
  "communityInviteCampaigns:getInviteState": { state: "active" },
  "communityInviteJoinClaims:getMyJoinClaim": null,
};

export function applyScenario(f: Record<string, unknown>, scenario: string) {
  if (scenario === "empty") {
    f["notifications:listMine"] = { page: [], isDone: true, continueCursor: "" };
    f["notifications:getMineDetail"] = { state: "not_found" };
  }
  if (scenario === "expired") f["notifications:getMineDetail"] = { state: "expired" };
}
