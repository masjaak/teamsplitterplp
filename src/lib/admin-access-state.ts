export type AdminAccessSnapshot = {
  role: string | null;
  status: string | null;
  permissions: string[];
  bootstrapAvailable: boolean;
  hasSuperadmin: boolean;
};

export type AdminAccessPageState =
  | "loading"
  | "bootstrap"
  | "superadmin"
  | "regular"
  | "pending"
  | "waiting"
  | "unauthorized";

export function resolveAdminAccessPageState(input: {
  loaded: boolean;
  access: AdminAccessSnapshot | null;
}): AdminAccessPageState {
  if (!input.loaded) return "loading";
  if (!input.access) return "unauthorized";
  if (input.access.bootstrapAvailable) return "bootstrap";
  if (input.access.role === "superadmin" && input.access.status === "active") {
    return "superadmin";
  }
  if (input.access.status === "pending") return "pending";
  if (input.access.status === "active") return "regular";
  return "waiting";
}
