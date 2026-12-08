// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  access: undefined as unknown,
  calls: [] as Array<{ name: string; args: unknown }>,
  summary: {
    activeRooms: 7,
    registrationOpen: 3,
    upcomingTournaments: 4,
    participantCount: 41,
    needsAttention: 2,
  } as unknown,
  pending: 9 as unknown,
}));

vi.mock("@/lib/plp-supabase-dev-config", () => ({ getSupabaseDevRoomsEnvFromVite: () => ({}) }));
vi.mock("@/lib/plp-supabase-admin", () => ({
  isSupabaseAdminRuntime: () => false,
  isCanonicalRuntimeEnabled: () => true,
  callSupabaseAdmin: vi.fn(),
}));
vi.mock("@/features/admin/shared/overview/AdminDashboardWidgets", () => ({
  AdminDashboardWidgets: () => <div data-testid="widgets" />,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref);
    harness.calls.push({ name, args });
    if (args === "skip") return undefined;
    if (name === "auth:getCurrentAdminAccess") return harness.access;
    if (name === "tournaments:dashboardSummary") return harness.summary;
    if (name === "publicReviews:pendingCount") return harness.pending;
    return undefined;
  },
}));

import { DashboardPage } from "./DashboardPage";

const SUMMARY = {
  activeRooms: 7,
  registrationOpen: 3,
  upcomingTournaments: 4,
  participantCount: 41,
  needsAttention: 2,
};

afterEach(() => {
  cleanup();
  harness.calls = [];
  harness.access = undefined;
  harness.summary = SUMMARY;
  harness.pending = 9;
});

const dashboardOnly = { role: "admin", status: "active", permissions: ["dashboard"] };
const withReview = { ...dashboardOnly, permissions: ["dashboard", "review_approval"] };
const withHermes = { ...dashboardOnly, permissions: ["dashboard", "hermes_ops"] };

describe("Overview (V01.1 m0NmRR / g8sm1 / D6n2if)", () => {
  it("puts Perlu perhatian before the three flat operational figures from dashboardSummary", () => {
    harness.access = dashboardOnly;
    const { container } = render(<DashboardPage adminToken="t" />);
    const text = container.textContent ?? "";
    const attention = text.indexOf("Perlu perhatian");
    expect(attention).toBeGreaterThanOrEqual(0);
    for (const label of ["Room aktif", "Pendaftaran terbuka", "Peserta terdaftar"]) {
      expect(text.indexOf(label)).toBeGreaterThan(attention);
    }
    const figures = screen.getByRole("list", { name: "Angka operasional" });
    expect(within(figures).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "7Room aktif",
      "3Pendaftaran terbuka",
      "41Peserta terdaftar",
    ]);
    // Operational widgets mount only on demand, below the overview.
    expect(screen.queryByTestId("widgets")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tampilkan ringkasan operasional" }));
    expect(
      screen.getByText("Perlu perhatian").compareDocumentPosition(screen.getByTestId("widgets")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("never loads the operational stats query for the overview", () => {
    harness.access = withReview;
    render(<DashboardPage adminToken="t" />);
    expect(harness.calls.some((c) => c.name === "communityStats:getAdminDashboardStats")).toBe(
      false,
    );
  });

  it("shows the review row and issues its count query only with review_approval", () => {
    harness.access = dashboardOnly;
    render(<DashboardPage adminToken="t" />);
    expect(screen.queryByText("Review menunggu moderasi")).toBeNull();
    const stats = harness.calls.filter((c) => c.name === "publicReviews:pendingCount");
    expect(stats.every((c) => c.args === "skip")).toBe(true);
    expect(within(screen.getByRole("table")).getByText("Turnamen draft")).toBeTruthy();
  });

  it("links each attention row to its real domain page with existing counts", () => {
    harness.access = withReview;
    render(<DashboardPage adminToken="t" />);
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Pekerjaan",
      "Konteks",
      "Tujuan",
    ]);
    expect(within(table).getByText("9 review pending")).toBeTruthy();
    expect(within(table).getByText("2 turnamen draft")).toBeTruthy();
    const hrefs = within(table)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/admin/review-approval", "/admin/tournaments"]);
    const mobile = screen.getAllByRole("link", { name: /Lihat detail/ });
    expect(mobile.map((a) => a.getAttribute("href"))).toEqual(hrefs);
    expect(screen.getByRole("link", { name: "Inbox admin" }).getAttribute("href")).toBe(
      "/admin/inbox",
    );
    expect(screen.getByRole("link", { name: /Kelola Tournament/ }).getAttribute("href")).toBe(
      "/admin/tournaments",
    );
    expect(
      screen.getByRole("link", { name: /Kelola Room Pendaftaran/ }).getAttribute("href"),
    ).toBe("/admin/tournaments/rooms");
  });

  it("shows the Hermes row and button only when hermes_ops resolves", () => {
    harness.access = withHermes;
    render(<DashboardPage adminToken="t" />);
    expect(within(screen.getByRole("table")).getByText("Periksa Hermes")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Buka Hermes Ops" }).getAttribute("href")).toBe(
      "/admin/hermes",
    );
    cleanup();
    harness.access = dashboardOnly;
    render(<DashboardPage adminToken="t" />);
    expect(screen.queryByText("Periksa Hermes")).toBeNull();
    expect(screen.queryByRole("link", { name: "Buka Hermes Ops" })).toBeNull();
  });

  it("does not issue the dashboard stats query or private rows until access resolves", () => {
    harness.access = undefined;
    render(<DashboardPage adminToken="t" />);
    const stats = harness.calls.filter((c) => c.name === "publicReviews:pendingCount");
    expect(stats.length).toBeGreaterThan(0);
    expect(stats.every((c) => c.args === "skip")).toBe(true);
    expect(screen.queryByText("Review menunggu moderasi")).toBeNull();
    expect(screen.queryByText("Periksa Hermes")).toBeNull();
  });

  // Row states: count loading → "Memuat…" row; count 0 → hidden; count > 0 → shown.
  // No visible rows and nothing loading → empty state. Hermes has no count: shown with hermes_ops.
  it("hides zero-count rows, shows an empty state, and keeps the upcoming count", () => {
    harness.access = withReview;
    harness.summary = { ...SUMMARY, needsAttention: 0 };
    harness.pending = 0;
    render(<DashboardPage adminToken="t" />);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Review menunggu moderasi")).toBeNull();
    expect(screen.queryByText("Turnamen draft")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(
      "Tidak ada pekerjaan yang menunggu keputusan.",
    );
    expect(screen.getByText("4 turnamen mendatang")).toBeTruthy();
  });

  it("keeps the Hermes row (no count) when every counted row is zero", () => {
    harness.access = { ...withHermes, permissions: ["dashboard", "hermes_ops"] };
    harness.summary = { ...SUMMARY, needsAttention: 0 };
    render(<DashboardPage adminToken="t" />);
    expect(within(screen.getByRole("table")).getByText("Periksa Hermes")).toBeTruthy();
    expect(screen.queryByText("Tidak ada pekerjaan yang menunggu keputusan.")).toBeNull();
  });

  it("shows loading rows instead of the empty state while counts load", () => {
    harness.access = withReview;
    harness.summary = undefined;
    harness.pending = undefined;
    render(<DashboardPage adminToken="t" />);
    expect(within(screen.getByRole("table")).getAllByText("Memuat…")).toHaveLength(2);
    expect(screen.queryByText("Tidak ada pekerjaan yang menunggu keputusan.")).toBeNull();
  });
});
