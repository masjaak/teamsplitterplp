// Harness only: a fixed admin session so admin panels render with fixture data.
export const getAdminToken = () => "fixture-admin-token";
export const adminMutation = async () => ({});
// Supabase-only admin paths (AdminDashboardWidgets, DashboardPage); the harness runs the Convex branch.
export const getSupabaseAdminToken = () => null;
export const getCurrentAdminAccess = async () => null;
// Full Admin shell/gate imports (harness never signs in or out).
export const ADMIN_ACCESS_CHANGED_EVENT = "plp-admin-access-changed";
export const describeAdminAuthError = (_error: unknown, fallback = "Gagal masuk.") => fallback;
export const getCurrentAdmin = async () => null;
export const loginAdminWithPassword = async () => null;
export const logoutAdmin = async () => {};
export const registerAdminWithInvite = async () => null;
export class AdminSessionExpiredError extends Error {}
