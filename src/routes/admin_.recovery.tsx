import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/admin_/recovery")({
  head: () => ({
    meta: [{ title: "Admin Recovery — Pak Login Pak" }, { name: "robots", content: "noindex" }],
  }),
  component: () => (
    <Navigate
      to="/admin/member-verification"
      search={{ section: undefined, view: undefined, claimId: undefined }}
      replace
    />
  ),
});
