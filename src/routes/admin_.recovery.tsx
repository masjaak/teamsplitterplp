import { createFileRoute } from "@tanstack/react-router";
import { AdminRecoveryPage } from "@/features/admin/recovery/AdminRecoveryPage";

export const Route = createFileRoute("/admin_/recovery")({
  head: () => ({ meta: [{ title: "Admin Recovery — Pak Login Pak" }, { name: "robots", content: "noindex" }] }),
  component: AdminRecoveryPage,
});
