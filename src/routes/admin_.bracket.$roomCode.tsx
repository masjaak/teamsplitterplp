import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft } from "lucide-react";
import { rowToRoom, type ConvexRoomRow, type Room } from "@/lib/rooms";
import {
  rowToPlayer,
  type ConvexPlayerRow,
  type Player,
} from "@/lib/players";
import { deriveSplitResultFromPlayers } from "@/lib/derive-split-result";
import {
  type BrandedTeam,
} from "@/lib/branded-teams";
import {
  loginAdmin,
  getAdminToken,
  describeAdminAuthError,
} from "@/lib/admin-auth";
import { getAdminLabel } from "@/lib/admin-session";
import { BracketSection } from "./admin";

export const Route = createFileRoute("/admin_/bracket/$roomCode")({
  head: () => ({ meta: [{ title: "Bracket Match — Admin" }] }),
  component: AdminBracketRoute,
});

function AdminBracketRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />;
  return <BracketRoomShell />;
}

function BracketRoomShell() {
  const { roomCode } = Route.useParams();

  // Reactive room + players. Same data path Dashboard uses on /admin —
  // Convex websocket pushes updates the moment any mutation commits.
  const roomRow = useQuery(anyApi.rooms.getRoomByCode, { roomCode }) as
    | ConvexRoomRow
    | null
    | undefined;
  const playerRows = useQuery(anyApi.players.listPlayersByRoom, { roomCode }) as
    | ConvexPlayerRow[]
    | null
    | undefined;

  const room: Room | null = useMemo(
    () => (roomRow ? rowToRoom(roomRow) : null),
    [roomRow],
  );
  const players: Player[] = useMemo(
    () => (playerRows ? playerRows.map(rowToPlayer) : []),
    [playerRows],
  );

  // Derive splitResult + brandedSelection from already-assigned players
  // (deterministic). Matches the same lazy-derivation that /admin uses
  // when opening an existing room — admin doesn't need to re-click
  // "Split Team" to be able to see / regenerate the bracket on this
  // page.
  const derived = useMemo(
    () => deriveSplitResultFromPlayers(players),
    [players],
  );
  const splitResult = derived?.result ?? null;
  const brandedSelection: BrandedTeam[] = derived?.brandedSelection ?? [];

  const adminLabel = useMemo(() => getAdminLabel(), []);

  if (roomRow === undefined || playerRows === undefined) {
    return (
      <div className="page-shell calm">
        <div className="page-frame mx-auto max-w-6xl py-10">
          <p className="text-sm text-[var(--ink-muted)]">Memuat data room…</p>
        </div>
      </div>
    );
  }
  if (!room) {
    return (
      <div className="page-shell calm">
        <div className="page-frame mx-auto max-w-6xl py-10">
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" /> Kembali ke Admin
          </Link>
          <p className="mt-6 text-sm text-destructive">
            Room dengan kode <code>{roomCode}</code> tidak ditemukan.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-shell calm">
      <div className="page-frame mx-auto max-w-6xl py-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              <ArrowLeft className="h-4 w-4" /> Kembali ke Admin
            </Link>
            <p className="eyebrow mt-3">Bracket Match</p>
            <h1 className="hero-display-md mt-1">{room.title}</h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Room <code>{room.roomCode}</code> · {players.length} player
              terdaftar
            </p>
          </div>
        </div>

        <BracketSection
          roomCode={room.roomCode}
          roomId={room.id}
          roomTitle={room.title}
          roomMatchAt={room.matchAt}
          roomTz={room.timezoneLabel}
          splitResult={splitResult}
          brandedSelection={brandedSelection}
          players={players}
          actorLabel={adminLabel}
        />
      </div>
    </div>
  );
}

function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) {
      toast.error("PIN belum diisi.");
      return;
    }
    setSubmitting(true);
    try {
      await loginAdmin(value, getAdminLabel());
      onUnlock();
    } catch (err) {
      toast.error(describeAdminAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <div className="page-shell">
      <div className="page-frame flex min-h-[60vh] items-center justify-center">
        <form
          onSubmit={submit}
          className="soft-card w-full max-w-sm space-y-4 p-6"
        >
          <div>
            <p className="eyebrow">Admin</p>
            <h1 className="text-xl font-semibold text-[var(--ink)]">
              Bracket Match
            </h1>
          </div>
          <input
            type="password"
            className="soft-input"
            placeholder="PIN admin"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            disabled={submitting}
          />
          <button
            type="submit"
            className="soft-button-primary w-full justify-center"
            disabled={submitting}
          >
            {submitting ? "Memverifikasi…" : "Buka"}
          </button>
        </form>
      </div>
    </div>
  );
}
