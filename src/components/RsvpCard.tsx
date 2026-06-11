// Phase 3 — RSVP card.
//
// Lets a signed-in member signal availability per tournament room
// before / during registration. Three states:
//   - yes   = "Iya, available"
//   - no    = "Engga"
//   - maybe = "Mungkin"
//
// Optional note (max 200 chars) for "kondisi kerjaan masih bisa pause"
// or similar context. Persists per (clerkUserId, roomId) — second
// submit overwrites the first.
//
// Renders a small live summary so members can see how many others are
// in / out. Helps with social proof + planning.

import { useEffect, useState } from "react";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Check, HelpCircle, X } from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";

type Response = "yes" | "no" | "maybe";

type Summary = { yes: number; no: number; maybe: number; total: number };

type MyResponse = {
  _id: string;
  response: Response;
  note: string | null;
  updatedAt: number;
} | null;

const RESPONSE_META: Record<
  Response,
  { label: string; bg: string; bgActive: string; icon: typeof Check }
> = {
  yes: {
    label: "Iya, gas",
    bg: "bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15",
    bgActive: "bg-emerald-500 text-white border-emerald-500",
    icon: Check,
  },
  maybe: {
    label: "Mungkin",
    bg: "bg-amber-500/10 text-amber-700 hover:bg-amber-500/15",
    bgActive: "bg-amber-500 text-white border-amber-500",
    icon: HelpCircle,
  },
  no: {
    label: "Engga",
    bg: "bg-red-500/10 text-red-700 hover:bg-red-500/15",
    bgActive: "bg-red-600 text-white border-red-600",
    icon: X,
  },
};

export function RsvpCard({ roomId }: { roomId: string }) {
  const { user, isLoaded } = useUser();
  const my = useQuery(
    anyApi.tournamentResponses.getMyResponse,
    isLoaded && user
      ? { clerkUserId: user.id, roomId: roomId as never }
      : "skip",
  ) as MyResponse | undefined;
  const summary = useQuery(anyApi.tournamentResponses.summarizeResponses, {
    roomId: roomId as never,
  }) as Summary | undefined;
  const setMyResponse = useMutation(anyApi.tournamentResponses.setMyResponse);
  const clearMyResponse = useMutation(
    anyApi.tournamentResponses.clearMyResponse,
  );

  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  // Sync note input when server response arrives / changes.
  useEffect(() => {
    if (my === undefined) return; // still loading
    setNote(my?.note ?? "");
  }, [my]);

  // Members must be signed in (the gate already enforces this on the
  // private app shell, but /room/$roomCode is also public for guest
  // registration — so we hide the card for guests).
  if (!isLoaded) return null;
  if (!user) return null;

  const submit = async (response: Response) => {
    setBusy(true);
    try {
      await setMyResponse({
        clerkUserId: user.id,
        roomId: roomId as never,
        response,
        note: note.trim() || undefined,
      });
      toast.success(
        response === "yes"
          ? "Mantap, lu masuk list available."
          : response === "maybe"
            ? "Oke, status mungkin tercatat."
            : "Oke, lu di-skip turney ini.",
      );
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan respons."));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    if (!my) return;
    if (!confirm("Hapus respons RSVP lu?")) return;
    setBusy(true);
    try {
      await clearMyResponse({
        clerkUserId: user.id,
        roomId: roomId as never,
      });
      setNote("");
      toast.success("Respons dihapus.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal hapus respons."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="soft-card p-5">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="eyebrow">RSVP</p>
          <h3 className="mt-0.5 text-base font-bold text-[var(--ink)]">
            Available, Pak?
          </h3>
        </div>
        {summary && summary.total > 0 && (
          <p className="text-[11px] text-[var(--ink-muted)]">
            <span className="font-semibold text-emerald-700">
              {summary.yes} iya
            </span>
            {" · "}
            <span className="font-semibold text-amber-700">
              {summary.maybe} mungkin
            </span>
            {" · "}
            <span className="font-semibold text-red-700">{summary.no} engga</span>
          </p>
        )}
      </div>
      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
        Sinyal dulu ke admin biar bisa siapin slot. Bisa di-update
        kapan aja.
      </p>

      {/* 3 response buttons */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        {(["yes", "maybe", "no"] as const).map((r) => {
          const meta = RESPONSE_META[r];
          const active = my?.response === r;
          const Icon = meta.icon;
          return (
            <button
              key={r}
              type="button"
              onClick={() => submit(r)}
              disabled={busy}
              className={
                "inline-flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-bold transition-colors disabled:opacity-50 " +
                (active
                  ? meta.bgActive
                  : "border-[var(--line)] " + meta.bg)
              }
            >
              <Icon className="h-4 w-4" />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      {/* Optional note */}
      <label className="mt-4 block">
        <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          Catatan (opsional)
        </p>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={200}
          placeholder="Misal: 'mungkin telat 30 menit', 'kalau anak udah tidur'"
          className="soft-input mt-1.5 w-full resize-none"
          disabled={busy}
        />
        <div className="mt-1 flex items-center justify-between">
          <p className="text-[10px] text-[var(--ink-muted)]">
            {note.length}/200
          </p>
          {my && (
            <button
              type="button"
              onClick={clear}
              disabled={busy}
              className="text-[11px] font-semibold text-red-700 underline-offset-2 hover:underline"
            >
              Hapus respons
            </button>
          )}
        </div>
      </label>

      {/* Save note button — only visible when note differs from saved */}
      {my && note.trim() !== (my.note ?? "") && (
        <button
          type="button"
          onClick={() => submit(my.response)}
          disabled={busy}
          className="soft-button-secondary mt-3 inline-flex w-full items-center justify-center !py-2"
        >
          {busy ? "Nyimpen…" : "Simpan catatan"}
        </button>
      )}

      {my && (
        <p className="mt-3 text-[11px] text-[var(--ink-muted)]">
          Update terakhir{" "}
          {new Date(my.updatedAt).toLocaleString("id-ID", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      )}
    </section>
  );
}
