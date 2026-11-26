import { createFileRoute } from "@tanstack/react-router";

// Clerk path routing moves through nested steps (/sign-in/verify-email-address, /sign-in/factor-one,
// /sign-in/sso-callback). The root renders the auth card; this catch-all keeps those URLs matched.
export const Route = createFileRoute("/sign-in/$")({});
