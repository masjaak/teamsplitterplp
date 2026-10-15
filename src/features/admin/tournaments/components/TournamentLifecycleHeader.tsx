import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { extractErrorMessage } from "@/lib/errors";
import { transitionTournament } from "@/lib/tournaments";
import { copyTournamentLink } from "../adapters/copyTournamentLink";
import { getNextLifecycleAction } from "./lifecycle-actions";
import { formatTournamentLabel as label } from "../model/labels";
import type { TournamentData } from "../model/types";

export function TournamentLifecycleHeader({ data }: { data: TournamentData }) {
  const selected = data.participants.filter(
    (participant) => participant.status === "selected",
  ).length;
  const action = getNextLifecycleAction(data);
  const canToggleRegistration =
    data.registration.state === "open" ||
    ["draft", "registration_open", "registration_closed"].includes(data.tournament.status);
  const [busy, setBusy] = useState(false);

  async function runAction() {
    if (!action) return;
    setBusy(true);
    try {
      const confirmed =
        action.event !== "start" ||
        !data.startReadiness.requiresConfirmation ||
        window.confirm(data.startReadiness.warnings[0]);
      if (!confirmed) return;
      await transitionTournament(
        data.tournament._id,
        action.event,
        action.event === "start" && data.startReadiness.requiresConfirmation,
      );
      toast.success(action.success);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mengubah status tournament."));
    } finally {
      setBusy(false);
    }
  }

  async function toggleRegistration() {
    setBusy(true);
    try {
      if (data.registration.state === "open") {
        await transitionTournament(data.tournament._id, "close_registration");
        toast.success("Registration ditutup. Bracket tetap dapat diedit.");
      } else {
        await transitionTournament(data.tournament._id, "open_registration");
        toast.success("Registration dibuka.");
      }
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mengubah registration."));
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (
      !data.tournament.archivedFromStatus ||
      !window.confirm(
        "Pulihkan tournament ke status sebelum archive? Semua match dan hasil tetap disimpan.",
      )
    )
      return;
    setBusy(true);
    try {
      await transitionTournament(data.tournament._id, "restore");
      toast.success("Tournament dipulihkan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal memulihkan tournament."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <header className="sticky top-[94px] z-20 rounded-2xl border border-[var(--line)] bg-[var(--surface)]/95 p-4 shadow-sm backdrop-blur sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{label(data.tournament.status)}</Badge>
            <Badge variant="outline">Registration {data.registration.state}</Badge>
            <span className="text-xs text-[var(--ink-muted)]">
              {selected} {data.tournament.participantMode === "individual" ? "player" : "team"}
            </span>
          </div>
          <p className="mt-2 truncate text-sm text-[var(--ink-muted)]">
            {label(data.tournament.formatPreset)} · team size {data.tournament.teamSize}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Button asChild variant="outline">
            <Link to="/admin/tournaments/rooms" search={{ room: data.room.roomCode }}>
              Kelola Room Pendaftaran
            </Link>
          </Button>
          <Button
            variant={data.registration.state === "open" ? "default" : "outline"}
            onClick={toggleRegistration}
            disabled={busy || !canToggleRegistration}
          >
            {data.registration.state === "open" ? "Tutup Registration" : "Buka Registration"}
          </Button>
          {action && (
            <Button
              onClick={runAction}
              disabled={busy || (action.event === "start" && !data.startReadiness.canStart)}
              className="flex-1 sm:flex-none"
            >
              {busy ? "Memproses…" : action.label}
            </Button>
          )}
          {data.tournament.status === "archived" && data.tournament.archivedFromStatus && (
            <Button variant="outline" onClick={restore} disabled={busy}>
              Pulihkan tournament
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="border border-transparent hover:border-[var(--line-strong)]"
                aria-label="Aksi tournament lainnya"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => void copyTournamentLink(`/room/${data.room.roomCode}`)}
              >
                Salin link registration
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => void copyTournamentLink(`/tournament/${data.tournament._id}`)}
              >
                Salin link tournament
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link
                  to="/admin/tournaments/$tournamentId"
                  params={{ tournamentId: data.tournament._id }}
                  search={{ tab: "settings" }}
                >
                  Settings
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {data.registration.state === "closed" && data.registration.reason === "deadline" && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Perbarui deadline sebelum membuka kembali registration agar tidak langsung auto-close.
        </p>
      )}
      {data.tournament.status === "ready" && !data.startReadiness.canStart && (
        <p className="mt-3 text-xs text-destructive">{data.startReadiness.blockers[0]}</p>
      )}
    </header>
  );
}
