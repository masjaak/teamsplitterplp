// Harness only: a fixed admin session so admin panels render with fixture data.
export const getAdminToken = () => "fixture-admin-token";
export const adminMutation = async () => ({});
// Supabase-only admin paths (AdminDashboardWidgets, DashboardPage); the harness runs the Convex branch.
export const getSupabaseAdminToken = () => null;
// Superadmin only on the Kelola admin screen; other screens keep the signed-out default.
const onAdmins = () => location.search.includes("admin-admins");
export const getCurrentAdminAccess = async () =>
  onAdmins() ? { role: "superadmin", status: "active", permissions: [] } : null;
// Full Admin shell/gate imports (harness never signs in or out).
export const ADMIN_ACCESS_CHANGED_EVENT = "plp-admin-access-changed";
export const describeAdminAuthError = (_error: unknown, fallback = "Gagal masuk.") => fallback;
export const getCurrentAdmin = async () =>
  onAdmins() ? { username: "pemilik-contoh", label: "Superadmin contoh" } : null;
export const listAdminAccess = async () =>
  ["active", "disabled"].map((status, n) => ({
    adminId: `a${n}`,
    accessId: `x${n}`,
    username: `admin-contoh-${n}`,
    label: `Admin contoh dengan nama panjang ${n}`,
    role: "admin",
    status,
    permissions: ["tournament_management"],
  }));
export const listAdminInvites = async () => [];
export const activateAdmin = async () => {};
export const changeMyAdminPassword = async () => {};
export const createAdminInvite = async () => null;
export const disableAdmin = async () => {};
export const grantPermission = async () => {};
export const removeAdmin = async () => {};
export const revokeAdminInvite = async () => ({ revoked: true });
export const revokePermission = async () => {};
export const updateMyAdminProfile = async () => {};
export const loginAdminWithPassword = async () => null;
export const logoutAdmin = async () => {};
export const registerAdminWithInvite = async () => null;
export class AdminSessionExpiredError extends Error {}
