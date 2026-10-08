import { ADMIN_CAPABILITIES } from "@/lib/admin-capabilities";

export type GeneratedInvite = {
  code: string;
  expiresAt: number;
  permissions: string[];
};

export const INVITE_CAPABILITIES = ADMIN_CAPABILITIES.filter(
  (capability) => capability.id !== "admin_management",
);

export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function capabilityLabel(id: string): string {
  return ADMIN_CAPABILITIES.find((capability) => capability.id === id)?.label ?? id;
}
