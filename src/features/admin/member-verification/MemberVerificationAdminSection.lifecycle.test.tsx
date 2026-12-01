// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Fragment, type ReactNode } from "react";

const harness = vi.hoisted(() => {
  const mutationRefs = {
    approve: {},
    needsReview: {},
    reject: {},
    ban: {},
    restorePending: {},
    setDeactivation: {},
    approveUpdate: {},
    rejectUpdate: {},
    bulkVerify: {},
  };
  return {
    mutationRefs,
    expectedStatus: new Map<unknown, string>([
      [mutationRefs.approve, "verified_member"],
      [mutationRefs.needsReview, "needs_review"],
      [mutationRefs.reject, "rejected"],
      [mutationRefs.ban, "banned"],
      [mutationRefs.restorePending, "pending_review"],
    ]),
    snapshots: {
      counts: {
        needsUpdate: 0,
        pendingReview: 0,
        profileUpdates: 0,
        needsReview: 0,
        verified: 0,
        rejected: 0,
        banned: 0,
      },
      rows: [] as Array<{ profileId: string; displayName: string; [key: string]: unknown }>,
    },
    mutationError: null as unknown,
    errorKind: "unexpected" as "session_expired" | "transient" | "unexpected",
    successToast: vi.fn(),
    errorToast: vi.fn(),
    membershipMutation: vi.fn(),
    approvalMutation: vi.fn(),
  };
});

vi.mock("convex/react", () => ({
  useConvex: () => ({ query: vi.fn() }),
  useQuery_experimental: ({ args }: { args: unknown }) => {
    if (args !== "skip" && typeof args === "object" && args !== null && "section" in args) {
      return {
        status: "success",
        data: {
          rows: harness.snapshots.rows,
          nextCursor: null,
          hasMore: false,
          totalMatched: harness.snapshots.rows.length,
          scannedCount: harness.snapshots.rows.length,
          isDone: true,
          capped: false,
        },
      };
    }
    return { status: "success", data: harness.snapshots.counts };
  },
}));

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    profiles: {
      manualApproveMemberVerificationProfile: harness.mutationRefs.approve,
      markMemberVerificationNeedsReview: harness.mutationRefs.needsReview,
      rejectMemberVerificationProfile: harness.mutationRefs.reject,
      banMemberVerificationProfile: harness.mutationRefs.ban,
      restoreMemberVerificationPending: harness.mutationRefs.restorePending,
      setMemberDeactivation: harness.mutationRefs.setDeactivation,
      approveProfileUpdateRequest: harness.mutationRefs.approveUpdate,
      rejectProfileUpdateRequest: harness.mutationRefs.rejectUpdate,
      bulkVerifyExistingProfiles: harness.mutationRefs.bulkVerify,
      getMemberVerificationCounts: {},
      listMemberVerificationProfiles: {},
    },
  },
}));

vi.mock("@/lib/admin-auth", () => ({
  ADMIN_ACCESS_CHANGED_EVENT: "plp:admin-access-changed",
  getAdminToken: () => "admin-session-token",
}));
vi.mock("@/lib/use-admin-mutation", () => ({
  useAdminMutation:
    (reference: unknown) =>
    async (args: { profileId: string; deactivated?: boolean; reason?: string; expectedUpdatedAt?: number }) => {
      if (reference === harness.mutationRefs.approve) harness.approvalMutation(args);
      if (harness.mutationError) throw harness.mutationError;
      if (reference === harness.mutationRefs.setDeactivation) {
        harness.membershipMutation(args);
        return { ok: true, deactivated: args.deactivated, updatedAt: 1235 };
      }
      return {
        ok: true,
        profileId: args.profileId,
        memberStatus: harness.expectedStatus.get(reference),
      };
    },
}));
vi.mock("@/lib/admin-runtime", () => ({
  buildRouteErrorDiagnostics: vi.fn(),
  classifyAdminError: () => harness.errorKind,
  clearStoredAdminSession: vi.fn(),
  getAdminSessionState: () => ({ present: true, valid: true }),
  recordAdminActionContext: vi.fn(),
}));
vi.mock("sonner", () => ({
  toast: { success: harness.successToast, error: harness.errorToast },
}));
vi.mock("lucide-react", () => ({
  Search: () => null,
  ShieldCheck: () => null,
}));
vi.mock("./CommunityInviteNeedsReviewTools", () => ({
  CommunityInviteNeedsReviewTools: ({
    rows,
    renderProfile,
  }: {
    rows: Array<{ profileId: string }>;
    renderProfile: (row: { profileId: string }) => ReactNode;
  }) => rows.map((row) => <Fragment key={row.profileId}>{renderProfile(row)}</Fragment>),
}));

import { MemberVerificationAdminSection } from "./MemberVerificationAdminSection";

function makeRows(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    profileId: `profile-${index + 1}`,
    displayName: `Member ${index + 1}`,
    bucket: "pending_review",
    memberStatus: "pending_review",
    approvable: true,
    canApprove: true,
    updatedAt: 1234,
    missingRequiredFields: [],
  }));
}

describe("MemberVerificationAdminSection rendered action lifecycle", () => {
  beforeEach(() => {
    Object.defineProperty(window, "prompt", { configurable: true, value: vi.fn(() => "Reviewed member") });
    Object.defineProperty(window, "confirm", { configurable: true, value: vi.fn(() => true) });
    harness.approvalMutation.mockClear();
  });
  it.each([null, "", "Reviewed member"])("does not mutate when reason/confirmation is cancelled: %s", reason => {
    vi.mocked(window.prompt).mockReturnValue(reason);
    vi.mocked(window.confirm).mockReturnValue(false);
    render(<MemberVerificationAdminSection initialSection="pending" />);
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]);
    expect(harness.approvalMutation).not.toHaveBeenCalled();
  });
  it("submits reviewed revision, reason and explicit confirmation", async () => {
    render(<MemberVerificationAdminSection initialSection="pending" />);
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]);
    await waitFor(() => expect(harness.approvalMutation).toHaveBeenCalledWith({ profileId: "profile-1", expectedUpdatedAt: 1234, reason: "Reviewed member", confirmed: true }));
  });
  it("confirms the website-only impact and submits a reason for deactivation", async () => {
    harness.snapshots.rows = [{ profileId: "deactivate-member", displayName: "Test Member", bucket: "verified_member", memberStatus: "verified_member", updatedAt: 1234 }];
    const prompt = vi.fn(() => "Requested by admin");
    const confirm = vi.fn((_message: string) => true);
    Object.defineProperty(window, "prompt", { configurable: true, value: prompt });
    Object.defineProperty(window, "confirm", { configurable: true, value: confirm });
    render(<MemberVerificationAdminSection initialSection="verified" />);
    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan Member" }));
    await waitFor(() => expect(harness.membershipMutation).toHaveBeenCalledWith({ profileId: "deactivate-member", deactivated: true, expectedUpdatedAt: 1234, reason: "Requested by admin" }));
    expect(confirm.mock.calls[0][0]).toContain("WhatsApp");
  });
  afterEach(cleanup);

  beforeEach(() => {
    harness.snapshots.rows = makeRows(2);
    harness.successToast.mockReset();
    harness.errorToast.mockReset();
    harness.mutationError = null;
    harness.errorKind = "unexpected";
  });

  it("follows the V01.1 qo5IH hierarchy: heading, Cari, Status member, records and section links", () => {
    render(<MemberVerificationAdminSection initialSection="pending" />);
    expect(screen.getByRole("heading", { level: 2, name: "Verifikasi member" })).not.toBeNull();
    expect(screen.getByRole("textbox", { name: "Cari" })).not.toBeNull();
    const status = screen.getByRole("combobox", { name: "Status member" }) as HTMLSelectElement;
    expect(status.value).toBe("pending");
    expect([...status.options].map((option) => option.value)).toEqual([
      "update",
      "pending",
      "updates",
      "needs",
      "verified",
      "rejected",
      "banned",
      "diagnostics",
    ]);
    const records = screen.getByRole("region", { name: "Daftar member" });
    expect(within(records).getByRole("heading", { name: "Member 1" })).not.toBeNull();
    // Full profile detail stays one disclosure away per record (V01.1 "Lihat detail").
    expect(within(records).getAllByText("Lihat detail")).toHaveLength(2);
    fireEvent.change(status, { target: { value: "verified" } });
    expect(status.value).toBe("verified");
    fireEvent.click(screen.getByRole("button", { name: "Legacy diagnostics" }));
    expect(status.value).toBe("diagnostics");
    fireEvent.click(screen.getByRole("button", { name: "Undangan & klaim" }));
    expect(status.value).toBe("needs");
    expect(within(screen.getByRole("note")).getByText("Keputusan admin")).not.toBeNull();
  });

  it.each([
    ["Approve", "verified_member"],
    ["Needs Review", "needs_review"],
    ["Reject", "rejected"],
    ["Ban", "banned"],
  ])("keeps the route mounted for %s after N→N-1", async (label, expectedStatus) => {
    const view = render(<MemberVerificationAdminSection initialSection="pending" />);
    const firstCard = screen.getByRole("heading", { name: "Member 1" }).closest("article");
    expect(firstCard).not.toBeNull();

    fireEvent.click(within(firstCard as HTMLElement).getByRole("button", { name: label }));
    await waitFor(() => expect(harness.successToast).toHaveBeenCalled());
    expect(harness.successToast).toHaveBeenCalledWith(
      expect.stringContaining(label === "Needs Review" ? "needs review" : "Member"),
    );
    expect(expectedStatus).toBe(
      harness.expectedStatus.get(
        label === "Approve"
          ? harness.mutationRefs.approve
          : label === "Needs Review"
            ? harness.mutationRefs.needsReview
            : label === "Reject"
              ? harness.mutationRefs.reject
              : harness.mutationRefs.ban,
      ),
    );

    harness.snapshots.rows = makeRows(2).slice(1);
    view.rerender(<MemberVerificationAdminSection initialSection="pending" />);

    expect(screen.getByRole("heading", { name: "Member 2" })).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "Member 1" })).toBeNull();
    expect(screen.queryByText("Halaman ini lagi ada kendala")).toBeNull();
    expect(screen.queryByText("Data verifikasi member gagal dimuat.")).toBeNull();
  });

  it("renders the explicit empty state for the last member transition 1→0", async () => {
    harness.snapshots.rows = makeRows(1);
    const view = render(<MemberVerificationAdminSection initialSection="pending" />);
    const card = screen.getByRole("heading", { name: "Member 1" }).closest("article");

    fireEvent.click(within(card as HTMLElement).getByRole("button", { name: "Needs Review" }));
    await waitFor(() => expect(harness.successToast).toHaveBeenCalled());

    harness.snapshots.rows = [];
    view.rerender(<MemberVerificationAdminSection initialSection="pending" />);

    expect(screen.getByText("Belum ada member pada kategori ini.")).not.toBeNull();
    expect(screen.queryByText("Halaman ini lagi ada kendala")).toBeNull();
  });

  it("shows a disabled Approve with the reason for an incomplete Needs Review row", () => {
    harness.snapshots.rows = [
      {
        profileId: "reza",
        displayName: "Reza",
        bucket: "needs_review",
        memberStatus: "needs_review",
        approvable: false,
        missingRequiredFields: ["Consent kultur PLP"],
        nextAction: "Lengkapi Consent kultur PLP lalu restore ke Pending Review.",
      },
    ];

    render(<MemberVerificationAdminSection initialSection="needs" />);

    expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Lengkapi Consent kultur PLP lalu restore ke Pending Review.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Restore Pending" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reject" })).not.toBeNull();
    expect(screen.getByText("Consent kultur PLP")).not.toBeNull();
  });

  it("disables Approve when a Pending row is not approvable", () => {
    harness.snapshots.rows = [
      {
        profileId: "incomplete-pending",
        displayName: "Pending Reza",
        bucket: "pending_review",
        memberStatus: "pending_review",
        approvable: false,
        missingRequiredFields: ["Consent kultur PLP"],
      },
    ];

    render(<MemberVerificationAdminSection initialSection="pending" />);
    const card = screen.getByRole("heading", { name: "Pending Reza" }).closest("article");

    expect(card).not.toBeNull();
    expect((within(card as HTMLElement).getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
    expect(
      within(card as HTMLElement).getByRole("button", { name: "Needs Review" }),
    ).not.toBeNull();
    expect(within(card as HTMLElement).getByRole("button", { name: "Reject" })).not.toBeNull();
    expect(within(card as HTMLElement).getByRole("button", { name: "Ban" })).not.toBeNull();
  });

  it("exposes direct approval and restore for a complete Needs Review row with canonical admission", () => {
    harness.snapshots.rows = [
      {
        profileId: "complete-reza",
        displayName: "Reza",
        bucket: "needs_review",
        memberStatus: "needs_review",
        approvable: true,
        canApprove: true,
        missingRequiredFields: [],
        nextAction: "Admin dapat langsung approve setelah review.",
      },
    ];

    render(<MemberVerificationAdminSection initialSection="needs" />);

    expect(screen.getByRole("button", { name: "Approve" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Restore Pending" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reject" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Ban" })).not.toBeNull();
  });

  it.each(["pending", "needs"] as const)("waits for canonical proof admission in %s while retaining other review actions", section => {
    const nextAction = "Menunggu bukti keanggotaan WhatsApp dari Hermes sebelum approval.";
    const row = {
      profileId: "proof-waiting", displayName: "Waiting Member", bucket: section === "pending" ? "pending_review" : "needs_review",
      memberStatus: section === "pending" ? "pending_review" : "needs_review", approvable: true, canApprove: false,
      missingRequiredFields: [], nextAction,
    };
    harness.snapshots.rows = [row];
    const view = render(<MemberVerificationAdminSection initialSection={section} />);
    expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(nextAction)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reject" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Ban" })).not.toBeNull();
    const card = screen.getByRole("heading", { name: "Waiting Member" }).closest("article")!;
    expect(within(card).getByRole("button", { name: section === "pending" ? "Needs Review" : "Restore Pending" })).not.toBeNull();
    // Reactive proof readback enables approval; no member/profile sync command.
    harness.snapshots.rows = [{ ...row, canApprove: true, nextAction: "Admin dapat langsung approve setelah review." }];
    view.rerender(<MemberVerificationAdminSection initialSection={section} />);
    expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(false);
    expect(harness.successToast).not.toHaveBeenCalled();
  });

  it("shows the safe Convex domain error instead of replacing it with a generic action toast", async () => {
    harness.mutationError = {
      data: "Profil belum lengkap. Lengkapi data verifikasi dulu sebelum approve.",
    };
    render(<MemberVerificationAdminSection initialSection="pending" />);

    fireEvent.click(
      within(
        screen.getByRole("heading", { name: "Member 1" }).closest("article") as HTMLElement,
      ).getByRole("button", { name: "Approve" }),
    );
    await waitFor(() => expect(harness.errorToast).toHaveBeenCalled());

    expect(harness.errorToast).toHaveBeenCalledWith(
      "Profil belum lengkap. Lengkapi data verifikasi dulu sebelum approve.",
    );
    expect(harness.errorToast).not.toHaveBeenCalledWith("Gagal approve member.");
  });

  it("handles an expired Admin session as controlled auth UX", async () => {
    harness.mutationError = {
      data: { code: "ADMIN_SESSION_EXPIRED", message: "Akses admin ditolak." },
    };
    harness.errorKind = "session_expired";
    render(<MemberVerificationAdminSection initialSection="pending" />);

    fireEvent.click(
      within(
        screen.getByRole("heading", { name: "Member 1" }).closest("article") as HTMLElement,
      ).getByRole("button", { name: "Approve" }),
    );
    await waitFor(() => expect(harness.errorToast).toHaveBeenCalled());

    expect(harness.errorToast).toHaveBeenCalledWith("Sesi Admin berakhir. Silakan login kembali.");
    expect(harness.errorToast).not.toHaveBeenCalledWith("Gagal approve member.");
  });
});
