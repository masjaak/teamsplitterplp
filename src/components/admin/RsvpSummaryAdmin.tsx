// Phase 3 — RSVP admin summary.
//
// Compact card admins use to see who said yes/no/maybe per room.
// Drops into /admin/bracket/$roomCode header. Live-reactive via
// Convex query.

import { useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Check, ChevronDown, ChevronUp, HelpCircle, X } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";

type Summary = { yes: number; no: number; maybe: number; total: number };

type ResponseRow = {
  _id: string;
  response: "yes" | "no" | "maybe";
  note: string | null;
  updatedAt: number;
  ingameNickname: string;
  mainRole: string | null;
  currentRank: string | null;
};

const RESPONSE_META = {
  yes: { label: "Iya", icon: Check, badge: "bg-emerald-500/15 text-emerald-700" },
  maybe: {
    label: "Mungkin",
    icon: HelpCircle,
    badge: "bg-amber-500/15 text-amber-700",
  },
  no: { label: "Engga", icon: X, badge: "bg-red-500/15 text-red-700" },
} as const;

export function RsvpSummaryAdmin({ roomId }: { roomId: string }) {
  const adminToken = getAdminToken();
  const summary = useQuery(anyApi.tournamentResponses.summarizeResponses, {
    roomId: roomId as never,
  }) as Summary | undefined;
  const [expanded, setExpanded] = useState(false);
  const list = useQuery(
    anyApi.tournamentResponses.listResponsesForRoom,
    expanded && adminToken
      ? {
          adminToken,
          roomId: roomId as never,
        }
      : "skip",
  ) as ResponseRow[] | undefined;

  if (!summary || summary.total === 0) {
    return (
      <div className="soft-card p-4 text-sm text-[var(--ink-muted)]">
        <p className="font-semibold text-[var(--ink)]">RSVP</p>
        <p className="mt-1 text-xs">Belum ada respons availability.</p>
      </div>
    );
  }

  return (
    <section className="soft-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            RSVP — {summary.total} respons
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs font-bold">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-1 text-emerald-700">
              <Check className="h-3 w-3" /> {summary.yes} iya
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-1 text-amber-700">
              <HelpCircle className="h-3 w-3" /> {summary.maybe} mungkin
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-1 text-red-700">
              <X className="h-3 w-3" /> {summary.no} engga
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="soft-button-secondary inline-flex items-center gap-1 !px-3 !py-1.5 text-xs"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" /> Tutup
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" /> Detail
            </>
          )}
        </button>
      </div>

      {expanded && list && list.length > 0 && (
        <ul className="mt-4 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-frame)]">
          {list.map((row) => {
            const meta = RESPONSE_META[row.response];
            const Icon = meta.icon;
            return (
              <li key={row._id} className="flex items-start gap-3 p-3">
                <span
                  className={
                    "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full " +
                    meta.badge
                  }
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[var(--ink)]">
                    {row.ingameNickname}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                    {meta.label}
                    {row.mainRole && ` · ${row.mainRole}`}
                    {row.currentRank && ` · ${row.currentRank}`}
                  </p>
                  {row.note && (
                    <p className="mt-1 text-xs italic text-[var(--ink-secondary)]">"{row.note}"</p>
                  )}
                </div>
                <span className="shrink-0 text-[10px] text-[var(--ink-muted)]">
                  {new Date(row.updatedAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
