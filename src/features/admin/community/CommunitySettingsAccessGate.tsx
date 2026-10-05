import { cloneElement, isValidElement, useEffect, type ReactElement, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { AdminSessionCheckingState } from "@/features/admin/shared/AdminRouteAuth";
import { getAdminToken } from "@/lib/admin-auth";
import { hasAdminCapability, type AdminAccessSnapshot } from "@/lib/admin-access-state";
import { logCommunityImageUploadStep } from "@/lib/community-image-upload";
import { CommunityForm } from "./CommunityForm";
import type { CommunityFormProps } from "./model";

export function CommunitySettingsAccessGate({ children }: { children: ReactNode }) {
  const adminToken = typeof window === "undefined" ? null : getAdminToken();
  const access = useQuery(api.auth.getCurrentAdminAccess, adminToken ? { adminToken } : "skip") as
    | AdminAccessSnapshot
    | null
    | undefined;

  useEffect(() => {
    if (access === undefined) return;
    const allowed = hasAdminCapability(access, "community_settings");
    logCommunityImageUploadStep(
      "capability",
      allowed ? "PASS" : "FAIL",
      allowed
        ? access?.role === "superadmin"
          ? "SUPERADMIN_COMMUNITY_SETTINGS_ALLOWED"
          : "COMMUNITY_SETTINGS_PERMISSION_PRESENT"
        : "COMMUNITY_SETTINGS_PERMISSION_MISSING",
      allowed ? undefined : "Community Settings permission is not available.",
    );
  }, [access]);

  if (access === undefined) return <AdminSessionCheckingState pageTitle="Community Settings" />;
  if (!hasAdminCapability(access, "community_settings")) {
    return (
      <div className="mx-auto max-w-xl px-4 py-6">
        <div className="soft-card p-5 sm:p-6" role="alert">
          <p className="eyebrow">Admin</p>
          <h1 className="hero-display-sm mt-1">Akses Community Settings diperlukan</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Akun ini belum memiliki izin untuk mengubah konten komunitas.
          </p>
        </div>
      </div>
    );
  }
  if (isValidElement(children) && children.type === CommunityForm) {
    return cloneElement(children as ReactElement<CommunityFormProps>, {
      diagnosticsEnabled: access?.role === "superadmin" && access.status === "active",
      adminRole: access?.role ?? null,
      canCommunitySettings: hasAdminCapability(access, "community_settings"),
    });
  }
  return children;
}
