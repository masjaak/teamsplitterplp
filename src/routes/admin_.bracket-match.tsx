import { createFileRoute } from "@tanstack/react-router";
import { BracketMatchContent } from "@/features/admin/bracket/BracketMatchSection";
import { BracketMatchRoutePage } from "@/features/admin/bracket/BracketMatchRoutePage";

export const Route = createFileRoute("/admin_/bracket-match")({
  head: () => ({ meta: [{ title: "Bracket Match — Admin" }] }),
  component: AdminBracketMatchRoute,
});

function AdminBracketMatchRoute() {
  return (
    <BracketMatchRoutePage>
      <BracketMatchContent />
    </BracketMatchRoutePage>
  );
}
