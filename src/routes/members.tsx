// /members — internal member directory (authenticated app shell).
//
// Phase 4: members/admins search the Database Member as the source of
// truth. Uses searchSafeMemberDatabaseRows which is SAFE BY SHAPE
// (never returns email/phone/rawRow) and excludes duplicate / inactive /
// needs_review. NOT a public directory — it lives behind the signed-in
// app shell; the underlying query is safe regardless of caller.

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft, Search, Users } from "lucide-react";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { getMembersBackNavigationState } from "@/lib/members-navigation";
import {
  formatMemberDisplayName,
  formatMemberLocation,
  formatMemberRoleRank,
  deriveMemberStatusBadge,
  type SafeMemberDatabaseRow,
} from "@/lib/member-source";

export const Route = createFileRoute("/members")({
  head: () => ({ meta: [{ title: "Database Member PLP — Pak Login Pak" }] }),
  component: MembersPage,
});

type SearchResult = {
  total: number;
  rows: Array<SafeMemberDatabaseRow & { displayName: string | null }>;
};

function MembersPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [province, setProvince] = useState("");

  const result = useQuery(anyApi.memberDirectory.searchSafeMemberDatabaseRows, {
    search: search.trim() || undefined,
    role: role.trim() || undefined,
    province: province.trim() || undefined,
    limit: 50,
  }) as SearchResult | undefined;

  const loading = result === undefined;
  const slowLoading = useSlowLoading(loading);
  const rows = useMemo(() => result?.rows ?? [], [result]);

  function handleBackClick() {
    const state =
      typeof window === "undefined"
        ? "fallback_home"
        : getMembersBackNavigationState(window.history.length);

    if (state === "can_go_back") {
      window.history.back();
      return;
    }

    void navigate({ to: "/" });
  }

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <button
          type="button"
          onClick={handleBackClick}
          className="members-back-button soft-button-secondary mb-5 w-auto gap-1.5"
          aria-label="Kembali dari Database Member"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Kembali
        </button>

        <header className="mb-6">
          <p className="eyebrow">Komunitas</p>
          <h1 className="hero-display-md mt-1">Database Member PLP</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Cari bapak-bapak berdasarkan nickname, role, rank, atau domisili.
          </p>
        </header>

        {/* Filters */}
        <div className="grid gap-2 sm:grid-cols-4">
          <label className="member-search-field relative sm:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nickname, username, kota…"
              className="soft-input w-full"
            />
          </label>
          <input
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Filter role"
            className="soft-input"
          />
          <input
            value={province}
            onChange={(e) => setProvince(e.target.value)}
            placeholder="Filter provinsi"
            className="soft-input"
          />
        </div>

        {loading && slowLoading && (
          <p className="mt-6 text-sm text-[var(--ink-muted)]">Memuat member…</p>
        )}

        {!loading && rows.length === 0 && (
          <div className="soft-card mt-6 flex flex-col items-center gap-3 p-10 text-center">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-frame)] text-[var(--ink-muted)]">
              <Users className="h-6 w-6" aria-hidden />
            </div>
            <p className="text-sm text-[var(--ink-secondary)]">
              Belum ketemu member yang cocok, pak.
            </p>
          </div>
        )}

        {rows.length > 0 && (
          <div className="mt-6 space-y-2">
            {rows.map((row) => (
              <MemberCard key={row.id} row={row} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

function MemberCard({ row }: { row: SafeMemberDatabaseRow & { displayName: string | null } }) {
  const name = formatMemberDisplayName(row);
  const location = formatMemberLocation(row);
  const { role, rank } = formatMemberRoleRank(row);
  const badge = deriveMemberStatusBadge(row.status);
  const toneClass =
    badge.tone === "emerald"
      ? "bg-emerald-500/15 text-emerald-700"
      : badge.tone === "sky"
        ? "bg-sky-500/15 text-sky-700"
        : "bg-zinc-500/15 text-zinc-600";

  return (
    <div className="soft-card flex items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="truncate font-semibold text-[var(--ink)]">{name}</p>
        <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
          {role} · {rank}
        </p>
        <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">{location}</p>
      </div>
      <span className={"shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold " + toneClass}>
        {badge.label}
      </span>
    </div>
  );
}
