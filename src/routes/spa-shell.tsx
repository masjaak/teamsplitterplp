import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/spa-shell")({
  // Marks the prerendered shell document Vercel serves for every non-root URL (see isSpaShellDocument).
  head: () => ({ meta: [{ name: "plp-spa-shell", content: "1" }] }),
  component: () => null,
});
