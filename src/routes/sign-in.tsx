import { createFileRoute } from "@tanstack/react-router";

// Dedicated sign-in path. The auth card itself is rendered by the root
// route (`__root.tsx`) based on `resolveAuthView(pathname)`; this route
// only needs to exist so `/sign-in` resolves (no notFound) and gets its
// own page metadata. Signed-in visitors are bounced away by the root's
// SignedInWithProfileGate.
export const Route = createFileRoute("/sign-in")({
  head: () => ({
    meta: [
      { title: "Masuk — Pak Login Pak" },
      {
        name: "description",
        content: "Masuk ke akun Pak Login Pak pakai email atau username.",
      },
    ],
  }),
});
