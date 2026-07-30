import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/admin_/tournaments")({
  head: () => ({
    meta: [{ title: "Tournament Management — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: Outlet,
});
