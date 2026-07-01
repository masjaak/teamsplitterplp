// /home — signed-in member app home.
//
// The public landing owns `/`; this route restores the member Home tab
// without sending authenticated users back to the marketing page.

import { createFileRoute } from "@tanstack/react-router";
import { HomeTab } from "@/components/HomeTab";

export const Route = createFileRoute("/home")({
  head: () => ({ meta: [{ title: "Home — Pak Login Pak" }] }),
  component: HomeTab,
});
