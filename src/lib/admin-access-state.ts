export type AdminAccessSnapshot = {
  role: string | null;
  status: string | null;
  permissions: string[];
};

export type AdminEffectiveAccessState =
  | "loading"
  | "superadmin"
  | "active_admin"
  | "pending"
  | "disabled"
  | "missing";

export type EffectiveAdminCapabilities = "all" | string[];

export type EffectiveAdminAccess = {
  state: AdminEffectiveAccessState;
  role: string | null;
  status: string | null;
  capabilities: EffectiveAdminCapabilities | undefined;
};

export type AdminAccessPageState =
  | "loading"
  | "superadmin"
  | "regular"
  | "pending"
  | "waiting"
  | "unauthorized";

export function resolveEffectiveAdminAccess(
  access: AdminAccessSnapshot | null | undefined,
): EffectiveAdminAccess {
  if (access === undefined) {
    return { state: "loading", role: null, status: null, capabilities: undefined };
  }
  if (access === null) {
    return { state: "missing", role: null, status: null, capabilities: [] };
  }
  if (access.role === "superadmin" && access.status === "active") {
    return {
      state: "superadmin",
      role: access.role,
      status: access.status,
      capabilities: "all",
    };
  }
  if (access.role === "admin" && access.status === "active") {
    return {
      state: "active_admin",
      role: access.role,
      status: access.status,
      capabilities: access.permissions,
    };
  }
  if (access.status === "pending") {
    return { state: "pending", role: access.role, status: access.status, capabilities: [] };
  }
  if (access.status === "disabled") {
    return { state: "disabled", role: access.role, status: access.status, capabilities: [] };
  }
  return { state: "missing", role: access.role, status: access.status, capabilities: [] };
}

export function resolveEffectiveAdminCapabilities(
  access: AdminAccessSnapshot | null | undefined,
): EffectiveAdminCapabilities | undefined {
  return resolveEffectiveAdminAccess(access).capabilities;
}

export function hasAdminCapability(
  access: AdminAccessSnapshot | null | undefined,
  capability: string,
): boolean {
  const capabilities = resolveEffectiveAdminCapabilities(access);
  return capabilities === "all" || (capabilities?.includes(capability) ?? false);
}

export function effectiveAdminRoleLabel(access: AdminAccessSnapshot | null | undefined): string {
  const state = resolveEffectiveAdminAccess(access).state;
  if (state === "loading") return "Memuat…";
  if (state === "superadmin") return "Superadmin";
  if (state === "active_admin") return "Admin";
  return "Akses tidak aktif";
}

export function resolveAdminAccessPageState(input: {
  loaded: boolean;
  access: AdminAccessSnapshot | null;
}): AdminAccessPageState {
  switch (resolveEffectiveAdminAccess(input.loaded ? input.access : undefined).state) {
    case "loading":
      return "loading";
    case "superadmin":
      return "superadmin";
    case "active_admin":
      return "regular";
    case "pending":
      return "pending";
    case "disabled":
      return "waiting";
    case "missing":
      return "unauthorized";
  }
}
