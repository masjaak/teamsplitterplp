// Harness only: a fixed admin session so admin panels render with fixture data.
export const getAdminToken = () => "fixture-admin-token";
export const adminMutation = async () => ({});
// Supabase-only admin paths (AdminDashboardWidgets, DashboardPage); the harness runs the Convex branch.
export const getSupabaseAdminToken = () => null;
export const getCurrentAdminAccess = async () => null;
