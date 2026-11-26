import { createFileRoute } from "@tanstack/react-router";

// Clerk path routing moves through nested steps (/sign-up/verify-email-address, /sign-up/factor-one,
// /sign-up/sso-callback). The root renders the auth card; this catch-all keeps those URLs matched.
export const Route = createFileRoute("/sign-up/$")({});
