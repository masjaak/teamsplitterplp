// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Fragment, type ReactNode } from "react";

const harness = vi.hoisted(() => {
  const mutationRefs = {
    approve: {},
    manualApprove: {},
    deleteMember: {},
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
      [mutationRefs.manualApprove, "verified_member"],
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
    manualApprovalMutation: vi.fn(),
    deleteMemberMutation: vi.fn(),
    convexQuery: vi.fn(),
    adminAccess: { role: "superadmin", status: "active", permissions: [] as string[] },
    deletionPreview: {
      canDelete: true,
      profileName: "Test Member",
      expectedUpdatedAt: 1234,
      previewToken: "synthetic-preview-token",
      confirmationPhrase: "HAPUS MEMBER",
      blockReason: null,
      counts: {
        erase: { profileUpdateRequests: 1, memberClaims: 0 },
        anonymize: { inboxNotifications: 1, pushSubscriptionHistory: 1, invitationOutboxRows: 1 },
        retain: { tournamentHistoryRows: 4, profileAuditRows: 2, sharedImportFiles: 1 },
      },
      retentionNotice: "Tournament snapshots, attendance, delivery and audit history are retained. Shared source-import files remain intact.",
    },
  };
});

vi.mock("convex/react", () => ({
  useConvex: () => ({ query: harness.convexQuery }),
  useQuery: () => harness.adminAccess,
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
    auth: { getCurrentAdminAccess: {} },
    profiles: {
      previewMemberDeletion: {},
      deleteMember: harness.mutationRefs.deleteMember,
      approveMemberVerificationProfile: harness.mutationRefs.approve,
      manualApproveMemberVerificationProfile: harness.mutationRefs.manualApprove,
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
    async (args: { profileId: string; deactivated?: boolean; reason?: string; expectedUpdatedAt?: number; confirmed?: boolean }) => {
      if (harness.mutationError) throw harness.mutationError;
      if (reference === harness.mutationRefs.deleteMember) {
        harness.deleteMemberMutation(args);
        return { ok: true, profileId: args.profileId, deletedAt: 1235, auditId: "synthetic-delete-audit" };
      }
      if (reference === harness.mutationRefs.setDeactivation) {
        harness.membershipMutation(args);
        return { ok: true, deactivated: args.deactivated, updatedAt: 1235 };
      }
      if (reference === harness.mutationRefs.manualApprove) {
        harness.manualApprovalMutation(args);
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
    updatedAt: 1234,
    approvable: true,
    canApprove: true,
    missingRequiredFields: [],
  }));
}

describe("MemberVerificationAdminSection rendered action lifecycle", () => {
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

  it("requires a reason and explicit confirmation for Manual Approve", async () => {
    harness.snapshots.rows = [{ profileId: "manual-approve-member", displayName: "Test Member", bucket: "needs_review", memberStatus: "needs_review", canApprove: true, approvable: true, missingRequiredFields: [], updatedAt: 1234 }];
    const prompt = vi.fn(() => "Eligibility and profile reviewed.");
    const confirm = vi.fn((_message: string) => true);
    Object.defineProperty(window, "prompt", { configurable: true, value: prompt });
    Object.defineProperty(window, "confirm", { configurable: true, value: confirm });
    render(<MemberVerificationAdminSection initialSection="needs" />);
    fireEvent.click(screen.getByRole("button", { name: "Manual Approve" }));
    await waitFor(() => expect(harness.manualApprovalMutation).toHaveBeenCalledWith({
      profileId: "manual-approve-member",
      expectedUpdatedAt: 1234,
      reason: "Eligibility and profile reviewed.",
      confirmed: true,
    }));
    expect(confirm.mock.calls[0][0]).toContain("Manual Approve");
    expect(harness.successToast).toHaveBeenCalledWith(expect.stringContaining("manual"));
  });

  it("previews Delete Member effects and requires reason, impact confirmation, and typed confirmation", async () => {
    harness.snapshots.rows = [{ profileId: "delete-member", displayName: "Test Member", bucket: "needs_review", memberStatus: "needs_review", canApprove: true, approvable: true, missingRequiredFields: [], updatedAt: 1234 }];
    const prompt = vi.fn().mockReturnValueOnce("Member requested account removal.").mockReturnValueOnce("HAPUS MEMBER");
    const confirm = vi.fn((_message: string) => true);
    Object.defineProperty(window, "prompt", { configurable: true, value: prompt });
    Object.defineProperty(window, "confirm", { configurable: true, value: confirm });
    render(<MemberVerificationAdminSection initialSection="needs" />);
    fireEvent.click(screen.getByRole("button", { name: "Hapus Member" }));
    await waitFor(() => expect(harness.deleteMemberMutation).toHaveBeenCalledWith({
      profileId: "delete-member",
      expectedUpdatedAt: 1234,
      previewToken: "synthetic-preview-token",
      reason: "Member requested account removal.",
      confirmationPhrase: "HAPUS MEMBER",
    }));
    expect(harness.convexQuery).toHaveBeenCalledWith({}, { adminToken: "admin-session-token", profileId: "delete-member" });
    expect(confirm.mock.calls[0][0]).toContain("Tournament snapshots, attendance, delivery and audit history are retained.");
    expect(confirm.mock.calls[0][0]).toContain("Shared source-import files remain intact");
    expect(harness.successToast).toHaveBeenCalledWith(expect.stringContaining("riwayat tournament"));
  });

  it("hides Delete Member from admins without the member_delete capability", () => {
    harness.adminAccess = { role: "admin", status: "active", permissions: ["member_review"] };
    render(<MemberVerificationAdminSection initialSection="pending" />);
    expect(screen.queryByRole("button", { name: "Hapus Member" })).toBeNull();
  });
  afterEach(cleanup);

  beforeEach(() => {
    Object.defineProperty(window, "prompt", { configurable: true, value: vi.fn(() => "Admin reason") });
    Object.defineProperty(window, "confirm", { configurable: true, value: vi.fn(() => true) });
    harness.snapshots.rows = makeRows(2);
    harness.adminAccess = { role: "superadmin", status: "active", permissions: [] };
    harness.convexQuery.mockReset();
    harness.convexQuery.mockResolvedValue(harness.deletionPreview);
    harness.successToast.mockReset();
    harness.errorToast.mockReset();
    harness.manualApprovalMutation.mockReset();
    harness.deleteMemberMutation.mockReset();
    harness.manualApprovalMutation.mockReset();
    harness.mutationError = null;
    harness.errorKind = "unexpected";
  });

  it.each([
    ["Manual Approve", "verified_member"],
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
        label === "Manual Approve"
          ? harness.mutationRefs.manualApprove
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

  it("shows a disabled Manual Approve with the reason for an incomplete Needs Review row", () => {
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

    expect((screen.getByRole("button", { name: "Manual Approve" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Lengkapi Consent kultur PLP lalu restore ke Pending Review.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Restore Pending" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reject" })).not.toBeNull();
    expect(screen.getByText("Consent kultur PLP")).not.toBeNull();
  });

  it("disables Manual Approve when a Pending row is not approvable", () => {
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
    expect((within(card as HTMLElement).getByRole("button", { name: "Manual Approve" }) as HTMLButtonElement).disabled).toBe(true);
    expect(
      within(card as HTMLElement).getByRole("button", { name: "Needs Review" }),
    ).not.toBeNull();
    expect(within(card as HTMLElement).getByRole("button", { name: "Reject" })).not.toBeNull();
    expect(within(card as HTMLElement).getByRole("button", { name: "Ban" })).not.toBeNull();
  });

  it("exposes Manual Approve and restore for a complete Needs Review row", () => {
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

    expect(screen.getByRole("button", { name: "Manual Approve" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Restore Pending" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reject" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Ban" })).not.toBeNull();
  });

  it.each(["pending", "needs"] as const)("waits for server manual-approval eligibility in %s while retaining other review actions", section => {
    const nextAction = "Lengkapi profil dan eligibility sebelum Manual Approve.";
    const row = {
      profileId: "proof-waiting", displayName: "Waiting Member", bucket: section === "pending" ? "pending_review" : "needs_review",
      memberStatus: section === "pending" ? "pending_review" : "needs_review", approvable: true, canApprove: false,
      missingRequiredFields: [], nextAction,
    };
    harness.snapshots.rows = [row];
    const view = render(<MemberVerificationAdminSection initialSection={section} />);
    expect((screen.getByRole("button", { name: "Manual Approve" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(nextAction)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reject" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Ban" })).not.toBeNull();
    const card = screen.getByRole("heading", { name: "Waiting Member" }).closest("article")!;
    expect(within(card).getByRole("button", { name: section === "pending" ? "Needs Review" : "Restore Pending" })).not.toBeNull();
    // Reactive server readback enables the manual decision; no profile sync command.
    harness.snapshots.rows = [{ ...row, canApprove: true, nextAction: "Admin dapat langsung approve setelah review." }];
    view.rerender(<MemberVerificationAdminSection initialSection={section} />);
    expect((screen.getByRole("button", { name: "Manual Approve" }) as HTMLButtonElement).disabled).toBe(false);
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
      ).getByRole("button", { name: "Manual Approve" }),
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
      ).getByRole("button", { name: "Manual Approve" }),
    );
    await waitFor(() => expect(harness.errorToast).toHaveBeenCalled());

    expect(harness.errorToast).toHaveBeenCalledWith("Sesi Admin berakhir. Silakan login kembali.");
    expect(harness.errorToast).not.toHaveBeenCalledWith("Gagal approve member.");
  });
});
