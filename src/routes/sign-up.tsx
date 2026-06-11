import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/sign-up")({
  head: () => ({
    meta: [
      { title: "Daftar — Pak Login Pak" },
      {
        name: "description",
        content: "Daftar akun Pak Login Pak.",
      },
    ],
  }),
});
