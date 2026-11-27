// /members — internal member directory (authenticated, outside the tab shell).
// No Pen frame: V01.3 extension via .plp-m-scope (page intro, Pen inputs,
// plain list rows) — see docs/MEMBER-DESIGN-MAPPING.md.
//
// Phase 4: members/admins search the Database Member as the source of
// truth. The server requires an eligible linked member profile and returns
// only the fields rendered here. The app shell is UX, not the auth boundary.

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft, MagnifyingGlass } from "@phosphor-icons/react/ssr";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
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
    <div className="plp-m-scope plp-m-members">
      <main className="plp-m-page">
        <button
          type="button"
          onClick={handleBackClick}
          className="members-back-button plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed"
          aria-label="Kembali dari Database Member"
        >
          <ArrowLeft size={20} aria-hidden />
          Kembali
        </button>

        <header className="plp-m-intro">
          <h1 className="plp-m-page-title">Database Member PLP</h1>
          <p className="plp-m-body-secondary">
            Cari bapak-bapak berdasarkan nickname, role, rank, atau domisili.
          </p>
        </header>

        <div className="plp-m-members-filters">
          <div className="plp-m-field-group plp-m-members-search">
            <label htmlFor="members-search" className="plp-m-field-label">
              Cari member
            </label>
            <div className="member-search-field">
              <MagnifyingGlass size={20} aria-hidden />
              <input
                id="members-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nickname, username, kota…"
                className="soft-input"
              />
            </div>
          </div>
          <div className="plp-m-field-group">
            <label htmlFor="members-role" className="plp-m-field-label">
              Role
            </label>
            <input
              id="members-role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Contoh: Mid"
              className="soft-input"
            />
          </div>
          <div className="plp-m-field-group">
            <label htmlFor="members-province" className="plp-m-field-label">
              Provinsi
            </label>
            <input
              id="members-province"
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              placeholder="Contoh: Jawa Barat"
              className="soft-input"
            />
          </div>
        </div>

        <RouteErrorBoundary
          fallback={(retry) => (
            <section className="plp-m-feedback plp-m-feedback--error" role="alert">
              <p className="plp-m-feedback-title">Database member belum berhasil dimuat.</p>
              <p className="plp-m-body-secondary">Filter tetap tersimpan. Coba lagi sebentar.</p>
              <button
                type="button"
                onClick={retry}
                className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
              >
                Coba Lagi
              </button>
            </section>
          )}
        >
          <MemberResults search={search} role={role} province={province} />
        </RouteErrorBoundary>
      </main>
    </div>
  );
}

function MemberResults({
  search,
  role,
  province,
}: {
  search: string;
  role: string;
  province: string;
}) {
  const result = useQuery(anyApi.memberDirectory.searchSafeMemberDatabaseRows, {
    search: search.trim() || undefined,
    role: role.trim() || undefined,
    province: province.trim() || undefined,
    limit: 50,
  }) as SearchResult | undefined;

  const loading = result === undefined;
  const slowLoading = useSlowLoading(loading);
  const rows = useMemo(() => result?.rows ?? [], [result]);

  if (loading) {
    return slowLoading ? (
      <p className="plp-m-body-secondary" aria-busy="true">
        Memuat member…
      </p>
    ) : null;
  }
  if (rows.length === 0) {
    return (
      <section className="plp-m-section">
        <h2 className="plp-m-subheading">Belum ketemu member yang cocok, pak.</h2>
        <p className="plp-m-body-secondary">Coba kata kunci lain atau kosongkan filter.</p>
      </section>
    );
  }
  return (
    <section className="plp-m-section" aria-label="Hasil pencarian member">
      <p className="plp-m-list-meta" aria-live="polite">
        {result.total > rows.length
          ? `Menampilkan ${rows.length} dari ${result.total} member`
          : `${rows.length} member`}
      </p>
      <ul className="plp-m-list">
        {rows.map((row, index) => (
          <li key={index}>
            <MemberRow row={row} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// Status is plain metadata text (no coloured pills) to match V01.3 list rows.
function MemberRow({ row }: { row: SafeMemberDatabaseRow & { displayName: string | null } }) {
  const name = formatMemberDisplayName(row);
  const location = formatMemberLocation(row);
  const { role, rank } = formatMemberRoleRank(row);
  const badge = deriveMemberStatusBadge(row.status);

  return (
    <div className="plp-m-list-row plp-m-member-row">
      <span className="plp-m-subheading plp-m-truncate">{name}</span>
      <span className="plp-m-body-secondary plp-m-truncate">
        {role} · {rank}
      </span>
      <span className="plp-m-list-meta plp-m-truncate">
        {location} · {badge.label}
      </span>
    </div>
  );
}
