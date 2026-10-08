import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { createTournament } from "@/lib/tournaments";
import { ArrowLeft, ShieldCheck } from "lucide-react";

type RoomOption = {
  _id: string;
  roomCode: string;
  title: string;
  status: string;
  playerCount: number;
  validPlayerCount: number;
  detectedTeamCount: number;
  existingBracket: boolean;
  suggestedParticipantMode: "individual" | "team";
};

const PRESETS = [
  ["single_elimination", "Single Elimination"],
  ["double_elimination", "Double Elimination"],
  ["round_robin", "Round Robin"],
  ["round_robin_to_single", "Round Robin → Single Elimination"],
  ["round_robin_to_double", "Round Robin → Double Elimination"],
  ["group_to_single", "Group Stage → Single Elimination"],
  ["group_to_double", "Group Stage → Double Elimination"],
  ["custom", "Custom Stages"],
] as const;

export function TournamentNewPage() {
  const [adminToken, setAdminToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : getAdminToken(),
  );
  if (!adminToken) {
    return (
      <AdminLoginGate pageTitle="Buat Tournament" onUnlock={() => setAdminToken(getAdminToken())} />
    );
  }
  return (
    <AdminCapabilityGate capability="tournament_management">
      <TournamentNewContent adminToken={adminToken} />
    </AdminCapabilityGate>
  );
}

function TournamentNewContent({ adminToken }: { adminToken: string }) {
  const navigate = useNavigate();
  const rooms = useQuery(anyApi.tournaments.roomOptions, { adminToken }) as
    | RoomOption[]
    | undefined;
  const [roomId, setRoomId] = useState("");
  const [name, setName] = useState("");
  const [participantMode, setParticipantMode] = useState<"individual" | "team">("individual");
  const [teamSize, setTeamSize] = useState(1);
  const [formatPreset, setFormatPreset] = useState("round_robin_to_double");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (roomId || !rooms?.length) return;
    const first = rooms[0];
    setRoomId(first._id);
    setName(first.title);
    setParticipantMode(first.suggestedParticipantMode);
    setTeamSize(first.suggestedParticipantMode === "individual" ? 1 : 5);
  }, [roomId, rooms]);

  const selectedRoom = useMemo(() => rooms?.find((room) => room._id === roomId), [roomId, rooms]);

  function chooseRoom(nextRoomId: string) {
    setRoomId(nextRoomId);
    const room = rooms?.find((candidate) => candidate._id === nextRoomId);
    if (!room) return;
    setName(room.title);
    setParticipantMode(room.suggestedParticipantMode);
    setTeamSize(room.suggestedParticipantMode === "individual" ? 1 : 5);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!roomId) return toast.error("Pilih room terlebih dahulu.");
    setSaving(true);
    try {
      const result = await createTournament({
        roomId,
        name,
        participantMode,
        teamSize: participantMode === "individual" ? 1 : teamSize,
        formatPreset,
      });
      toast.success("Draft tournament dibuat.");
      await navigate({
        to: "/admin/tournaments/$tournamentId",
        params: { tournamentId: result.tournamentId },
        search: { tab: "participants" },
      });
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal membuat tournament."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell
      currentPath="/admin/tournaments"
      title="Buat Tournament"
      subtitle="Hubungkan konfigurasi kompetitif baru ke room tanpa mengubah data registration existing."
    >
      <div className="mx-auto max-w-3xl space-y-5">
        <Button asChild variant="ghost">
          <Link to="/admin/tournaments">
            <ArrowLeft /> Kembali
          </Link>
        </Button>

        <form
          onSubmit={submit}
          className="space-y-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Room" className="sm:col-span-2">
              <select
                value={roomId}
                onChange={(event) => chooseRoom(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                required
              >
                <option value="">Pilih room</option>
                {(rooms ?? []).map((room) => (
                  <option key={room._id} value={room._id}>
                    {room.title} ({room.roomCode})
                  </option>
                ))}
              </select>
            </Field>

            {selectedRoom && (
              <div className="sm:col-span-2 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Conversion preview — belum ada data yang diubah</p>
                    <p className="mt-1 text-[var(--ink-muted)]">
                      {selectedRoom.playerCount} registered player · {selectedRoom.validPlayerCount}{" "}
                      valid · {selectedRoom.detectedTeamCount} team terdeteksi · mode yang
                      disarankan: <strong>{selectedRoom.suggestedParticipantMode}</strong>.
                    </p>
                    {selectedRoom.existingBracket && (
                      <p className="mt-2 text-amber-700">
                        Existing bracket terdeteksi dan akan tetap dipertahankan.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <Field label="Nama tournament" className="sm:col-span-2">
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                required
              />
            </Field>

            <Field label="Participant mode">
              <select
                value={participantMode}
                onChange={(event) => {
                  const mode = event.target.value as "individual" | "team";
                  setParticipantMode(mode);
                  if (mode === "individual") setTeamSize(1);
                }}
                className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="individual">Individual (1 player = 1 participant)</option>
                <option value="team">Team (1 team = 1 participant)</option>
              </select>
            </Field>

            <Field label="Team size">
              <Input
                type="number"
                min={1}
                max={20}
                value={participantMode === "individual" ? 1 : teamSize}
                onChange={(event) => setTeamSize(Number(event.target.value))}
                disabled={participantMode === "individual"}
                required
              />
            </Field>

            <Field label="Format preset" className="sm:col-span-2">
              <select
                value={formatPreset}
                onChange={(event) => setFormatPreset(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {PRESETS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-[var(--line)] pt-5 sm:flex-row sm:justify-end">
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link to="/admin/tournaments">Batal</Link>
            </Button>
            <Button type="submit" disabled={saving || !rooms} className="w-full sm:w-auto">
              {saving ? "Menyimpan…" : "Simpan Draft"}
            </Button>
          </div>
        </form>
      </div>
    </AdminShell>
  );
}

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <Label className="mb-2 block">{label}</Label>
      {children}
    </div>
  );
}
