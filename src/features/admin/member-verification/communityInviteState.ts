export type InviteComposerState =
  | "idle"
  | "preview_ready"
  | "confirming"
  | "submitting"
  | "queued"
  | "error";

export function toggleInviteSelection(selected: string[], profileId: string) {
  return selected.includes(profileId)
    ? selected.filter((id) => id !== profileId)
    : [...selected, profileId];
}

export function nextInviteComposerState(
  current: InviteComposerState,
  event: "preview" | "confirm" | "submit" | "queued" | "error" | "reset",
): InviteComposerState {
  if (current === "submitting" && event === "submit") return current;
  if (event === "preview") return "preview_ready";
  if (current === "preview_ready" && event === "confirm") return "confirming";
  if (current === "confirming" && event === "submit") return "submitting";
  if (event === "queued") return "queued";
  if (event === "error") return "error";
  if (event === "reset") return "idle";
  return current;
}

export function deriveInviteStatus(input: {
  inboxCreatedAt?: number | null;
  pushStatus?: "queued" | "no_subscription" | "sent" | "partial_failure" | "failed" | null;
  openedAt?: number | null;
  ctaClickedAt?: number | null;
  skippedAt?: number | null;
  expiresAt?: number | null;
  now?: number;
}) {
  if (input.ctaClickedAt) return "Link Dibuka";
  if (input.openedAt) return "Undangan Dibuka";
  if (input.expiresAt && input.expiresAt <= (input.now ?? Date.now())) return "Undangan Kedaluwarsa";
  if (input.skippedAt) return "Gagal Diproses";
  if (input.pushStatus === "no_subscription") return "Tanpa Push";
  if (input.pushStatus === "sent") return "Push Terkirim";
  if (input.pushStatus === "partial_failure") return "Sebagian Push Gagal";
  if (input.pushStatus === "failed") return "Sebagian Push Gagal";
  if (input.inboxCreatedAt) return "Inbox Terkirim";
  if (input.pushStatus === "queued") return "Undangan Dijadwalkan";
  return "Belum Diundang";
}

export function canConfirmCommunityInvitePreview(gate: { allowed: boolean; reason?: string }) {
  return gate.allowed;
}

export function formatCommunityInvitePreviewMessage(input: {
  gate: { allowed: boolean; reason?: string };
  selectedRows: number;
  eligibleRecipients: number;
  skippedRecipients: number;
  activePushRecipients: number;
  maximumRecipients: number;
}) {
  if (!input.gate.allowed) {
    if (input.gate.reason === "empty") {
      return "Tidak ada penerima yang masih memenuhi syarat.";
    }
    if (input.gate.reason === "limit") {
      return `Jumlah penerima eligible ${input.eligibleRecipients} melebihi batas campaign ${input.maximumRecipients}.`;
    }
    return `Pengiriman masih diblokir oleh safety gate (${input.gate.reason ?? "belum diaktifkan"}).`;
  }
  const pushCopy =
    input.activePushRecipients === 0
      ? "Tidak ada perangkat dengan push aktif."
      : `Push dijadwalkan untuk ${input.activePushRecipients} penerima.`;
  const skippedCopy =
    input.skippedRecipients > 0
      ? ` ${input.skippedRecipients} penerima dilewati karena tidak lagi memenuhi syarat.`
      : "";
  return `${input.eligibleRecipients} calon member akan menerima undangan melalui Inbox. ${pushCopy}${skippedCopy}`;
}
