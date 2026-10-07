import { toast } from "sonner";

export async function copyTournamentLink(path: string) {
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  await navigator.clipboard.writeText(url);
  toast.success("Link disalin.");
}
