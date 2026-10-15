import { v } from "convex/values";

export const notificationAction = v.object({
  kind: v.union(
    v.literal("internal_route"),
    v.literal("secure_invite"),
    v.literal("external_https"),
    v.literal("secure_attachment"),
  ),
  label: v.string(),
  target: v.optional(v.string()),
  attachmentIndex: v.optional(v.number()),
});

export const notificationAttachment = v.object({
  kind: v.union(
    v.literal("external_link"),
    v.literal("internal_resource"),
    v.literal("secure_file"),
    v.literal("image"),
    v.literal("secure_invite"),
  ),
  label: v.string(),
  description: v.optional(v.string()),
  target: v.optional(v.string()),
  storageId: v.optional(v.id("_storage")),
  filename: v.optional(v.string()),
  mimeType: v.optional(v.string()),
  size: v.optional(v.number()),
  expiresAt: v.optional(v.number()),
});

export const adminInboxPreviewRow = v.object({
  notificationId: v.id("userNotifications"),
  title: v.string(),
  bodyPreview: v.string(),
  readAt: v.union(v.number(), v.null()),
  resolvedAt: v.union(v.number(), v.null()),
  action: v.union(
    v.object({ kind: v.literal("internal_route"), label: v.string(), target: v.string() }),
    v.object({ kind: v.literal("secure_invite"), label: v.string() }),
    v.object({
      kind: v.literal("external_https"),
      label: v.string(),
      target: v.string(),
      hostname: v.string(),
    }),
    v.object({
      kind: v.literal("secure_attachment"),
      label: v.string(),
      attachmentIndex: v.number(),
    }),
    v.null(),
  ),
});
