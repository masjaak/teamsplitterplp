export type AdminAccessSnapshot = {
  role: string | null;
  status: string | null;
  permissions: string[];
};

export type AdminAccessPageState =
  | "loading"
  | "superadmin"
  | "regular"
  | "pending"
  | "waiting"
  | "unauthorized";

export function effectiveAdminRoleLabel(
  access: AdminAccessSnapshot | null | undefined,
): string {
  if (access === undefined) return "Memuat…";
  if (access?.role === "superadmin" && access.status === "active") return "Superadmin";
  if (access?.role === "admin" && access.status === "active") return "Admin";
  return "Akses tidak aktif";
}

export function resolveAdminAccessPageState(input: {
  loaded: boolean;
  access: AdminAccessSnapshot | null;
}): AdminAccessPageState {
  if (!input.loaded) return "loading";
  if (!input.access) return "unauthorized";
  if (input.access.role === "superadmin" && input.access.status === "active") {
    return "superadmin";
  }
  if (input.access.status === "pending") return "pending";
  if (input.access.status === "active") return "regular";
  return "waiting";
}
