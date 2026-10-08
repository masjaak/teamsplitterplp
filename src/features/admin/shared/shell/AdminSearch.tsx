import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { type EffectiveAdminCapabilities } from "@/lib/admin-access-state";
import { ADMIN_NAV_GROUPS, filterNavGroupsByCapabilities, resolveAdminNavHref, type AdminNavItem } from "@/lib/admin-nav";
import { useHydratedAdminToken } from "./AdminNotifications";
import styles from "./AdminSearch.module.css";

export function AdminSearch({
  selectedRoomCode,
  enabled,
  myCapabilities,
}: {
  selectedRoomCode?: string;
  enabled: boolean;
  myCapabilities: EffectiveAdminCapabilities | null | undefined;
}) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const adminToken = useHydratedAdminToken();
  const normalizedQuery = query.trim().toLowerCase();
  const canManageTournaments =
    myCapabilities === "all" || myCapabilities?.includes("tournament_management") === true;
  const tournaments = useQuery(
    anyApi.tournaments.list,
    enabled && canManageTournaments && adminToken && normalizedQuery.length >= 2 ? { adminToken } : "skip",
  ) as
    | Array<{
        _id: string;
        name: string;
        room?: { roomCode: string; title: string } | null;
      }>
    | undefined;
  const results = useMemo(() => {
    const searchableGroups = filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, myCapabilities);
    const menuResults = [
      ...searchableGroups
        .flatMap((group) => group.items)
        .map((item) => ({ item, href: resolveAdminNavHref(item, selectedRoomCode) }))
        .filter((entry): entry is { item: AdminNavItem; href: string } => entry.href !== null)
        .map(({ item, href }) => ({
          label: item.label,
          description: item.description ?? "",
          href,
        })),
      ...(canManageTournaments
        ? [
            {
              label: "Room Pendaftaran",
              description: "Kelola room, deadline, capacity, dan join policy.",
              href: "/admin/tournaments/rooms",
            },
            {
              label: "Legacy Room Tools",
              description: "Jalur kompatibilitas untuk room dan team setup lama.",
              href: "/admin/tournaments/legacy-tools",
            },
          ]
        : []),
    ].filter(({ label, description }) => {
      if (!normalizedQuery) return false;
      return `${label} ${description}`.toLowerCase().includes(normalizedQuery);
    });

    const entityResults = canManageTournaments
      ? (tournaments ?? []).flatMap((tournament) => {
          const values = [
            {
              label: tournament.name,
              description: "Tournament",
              href: `/admin/tournaments/${tournament._id}`,
            },
          ];
          if (tournament.room) {
            values.push({
              label: `Room Pendaftaran · ${tournament.room.title}`,
              description: tournament.room.roomCode,
              href: `/admin/tournaments/rooms?room=${encodeURIComponent(tournament.room.roomCode)}`,
            });
          }
          return values.filter(({ label, description }) =>
            `${label} ${description}`.toLowerCase().includes(normalizedQuery),
          );
        })
      : [];

    return [...menuResults, ...entityResults]
      .filter(
        (entry, index, entries) =>
          entries.findIndex((candidate) => candidate.href === entry.href) === index,
      )
      .slice(0, 8);
  }, [canManageTournaments, myCapabilities, normalizedQuery, selectedRoomCode, tournaments]);

  return (
    <div className="relative w-full md:w-[320px]">
      <Search
        className={`${styles.icon} pointer-events-none absolute top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--ink-muted)]`}
      />
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className={styles.input}
        placeholder="Cari menu admin..."
      />
      {results.length > 0 ? (
        <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-40 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1 shadow-lg">
          {results.map(({ label, href }) => (
            <button
              key={href}
              type="button"
              onClick={() => {
                setQuery("");
                void navigate({ href });
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
            >
              <span className="min-w-0 flex-1 truncate">{label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function AdminSearchUnavailable() {
  return (
    <span className="text-xs text-[var(--ink-muted)]" role="status">
      Pencarian sementara tidak tersedia.
    </span>
  );
}
