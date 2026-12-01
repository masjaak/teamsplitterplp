import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import { toast } from "sonner";
import { ADMIN_ACCESS_CHANGED_EVENT } from "@/lib/admin-auth";
import {
  buildRouteErrorDiagnostics, classifyAdminError, clearStoredAdminSession,
  getAdminSessionState, recordAdminActionContext,
} from "@/lib/admin-runtime";
import { extractErrorMessage } from "@/lib/errors";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import type { VerificationDashboard, VerificationProfile, VerificationStatus } from "./memberVerificationState";

type MutationResult = { ok: true; profileId: string; memberStatus: VerificationStatus };
type UpdateMutationResult = {
  ok: true;
  requestId: string;
  profileId: string;
  status: "approved" | "rejected";
};

export function useMemberVerificationActions(result: VerificationDashboard | null) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const approve = useAdminMutation<{ profileId: string; expectedUpdatedAt: number; reason: string; confirmed: true }, MutationResult>(
    api.profiles.manualApproveMemberVerificationProfile,
  );
  const setMemberDeactivation = useAdminMutation<
    { profileId: string; expectedUpdatedAt: number; deactivated: boolean; reason: string },
    { ok: true; updatedAt: number; deactivated: boolean }
  >(api.profiles.setMemberDeactivation);
  const markNeedsReview = useAdminMutation<{ profileId: string }, MutationResult>(
    api.profiles.markMemberVerificationNeedsReview,
  );
  const reject = useAdminMutation<{ profileId: string }, MutationResult>(
    api.profiles.rejectMemberVerificationProfile,
  );
  const ban = useAdminMutation<{ profileId: string }, MutationResult>(
    api.profiles.banMemberVerificationProfile,
  );
  const restorePending = useAdminMutation<{ profileId: string }, MutationResult>(
    api.profiles.restoreMemberVerificationPending,
  );
  const approveProfileUpdate = useAdminMutation<{ requestId: string }, UpdateMutationResult>(
    api.profiles.approveProfileUpdateRequest,
  );
  const rejectProfileUpdate = useAdminMutation<
    { requestId: string; reason?: string },
    UpdateMutationResult
  >(api.profiles.rejectProfileUpdateRequest);
  const bulkVerifyExisting = useAdminMutation<
    { dryRun: false },
    {
      ok: true;
      verifiedCount: number;
      skippedBlockedCount: number;
      skippedIncompleteCount: number;
      skippedAlreadyStatusedCount: number;
      remainingEligible: number;
    }
  >(api.profiles.bulkVerifyExistingProfiles);

  async function runAction(
    profileId: string,
    action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending",
  ) {
    let manualApproval: { expectedUpdatedAt: number; reason: string } | undefined;
    if (action === "approve") {
      const row = [...(result?.pendingReview ?? []), ...(result?.needsReview ?? [])].find(row => row.profileId === profileId);
      if (!row || typeof row.updatedAt !== "number") {
        toast.error("Data member belum siap. Muat ulang sebelum Manual Approve.");
        return;
      }
      const reason = window.prompt("Alasan Manual Approve member ini?")?.trim();
      if (!reason) {
        if (reason === "") toast.error("Alasan wajib diisi.");
        return;
      }
      if (!window.confirm(`Manual Approve ${row.displayName || "member"}?\n\nSaya telah meninjau profil dan eligibility member. Approval ini tidak menandakan bukti keanggotaan WhatsApp dari Hermes.\n\nAlasan: ${reason}`)) return;
      manualApproval = { expectedUpdatedAt: row.updatedAt, reason };
    }
    recordAdminActionContext(action);
    setBusyId(profileId);
    try {
      const config = actionConfig(action, manualApproval);
      const res = await config.run(profileId);
      if (res.ok === true && res.memberStatus === config.expectedStatus) {
        toast.success(config.success);
        return;
      }
      console.error("[Member Verification] Unexpected mutation result", {
        action,
        ok: res?.ok === true,
        memberStatus: res?.memberStatus,
      });
      toast.error(config.error);
    } catch (error) {
      console.error(
        `[Member Verification] ${action} failed`,
        buildRouteErrorDiagnostics({
          error,
          adminSessionPresent: getAdminSessionState().present,
          adminSessionValid: getAdminSessionState().valid,
          actionContext: action,
        }),
      );
      const errorKind = classifyAdminError(
        error,
        typeof navigator === "undefined" ? true : navigator.onLine,
      );
      if (errorKind === "session_expired") {
        clearStoredAdminSession();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT));
        }
        toast.error("Sesi Admin berakhir. Silakan login kembali.");
      } else if (errorKind === "transient") {
        toast.error("Koneksi Admin sedang disambungkan kembali. Coba lagi.");
      } else {
        toast.error(extractErrorMessage(error, actionConfig(action).error));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function runUpdateAction(requestId: string, action: "approve_update" | "reject_update") {
    recordAdminActionContext(action);
    setBusyId(requestId);
    try {
      const reason =
        action === "reject_update"
          ? window.prompt("Alasan reject update profile? Kosongkan kalau tidak perlu.")?.trim() ||
            undefined
          : undefined;
      const res =
        action === "approve_update"
          ? await approveProfileUpdate({ requestId })
          : await rejectProfileUpdate({ requestId, reason });
      if (res.ok === true) {
        toast.success(
          action === "approve_update"
            ? "Update profile berhasil diapprove."
            : "Update profile berhasil direject.",
        );
        return;
      }
      toast.error("Gagal memproses update profile.");
    } catch (error) {
      console.error(
        `[Member Verification] ${action} failed`,
        buildRouteErrorDiagnostics({
          error,
          adminSessionPresent: getAdminSessionState().present,
          adminSessionValid: getAdminSessionState().valid,
          actionContext: action,
        }),
      );
      toast.error("Gagal memproses update profile.");
    } finally {
      setBusyId(null);
    }
  }

  async function runMembershipAction(row: VerificationProfile, deactivated: boolean) {
    if (typeof row.updatedAt !== "number") {
      toast.error("Data member belum siap. Muat ulang sebelum mengubah status.");
      return;
    }
    const verb = deactivated ? "Nonaktifkan" : "Aktifkan kembali";
    const reason = window.prompt(`Alasan ${verb.toLowerCase()} keanggotaan website?`)?.trim();
    if (!reason) {
      if (reason === "") toast.error("Alasan wajib diisi.");
      return;
    }
    const impacts = deactivated
      ? "Akses fitur member dan pendaftaran website akan dinonaktifkan. Riwayat turnamen tetap disimpan. WhatsApp group dan akun login tidak diubah."
      : "Akses fitur member dapat pulih mengikuti status verifikasi saat ini. Riwayat turnamen dan WhatsApp group tidak diubah.";
    if (!window.confirm(`${verb} ${row.displayName || "member"}?\n\n${impacts}\n\nAlasan: ${reason}`)) return;
    setBusyId(row.profileId);
    try {
      const result = await setMemberDeactivation({
        profileId: row.profileId,
        expectedUpdatedAt: row.updatedAt,
        deactivated,
        reason,
      });
      if (result.ok && result.deactivated === deactivated) toast.success(deactivated ? "Keanggotaan website dinonaktifkan." : "Keanggotaan website diaktifkan kembali.");
      else toast.error("Status member belum berubah. Muat ulang dan tinjau kembali.");
    } catch (error) {
      toast.error(extractErrorMessage(error, `Tidak dapat ${verb.toLowerCase()} keanggotaan.`));
    } finally {
      setBusyId(null);
    }
  }

  function actionConfig(action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending", review?: { expectedUpdatedAt: number; reason: string }) {
    const configs = {
      approve: {
        expectedStatus: "verified_member" as const,
        success: "Member berhasil diapprove.",
        error: "Gagal approve member.",
        run: (profileId: string) => approve({ profileId, expectedUpdatedAt: review!.expectedUpdatedAt, reason: review!.reason, confirmed: true }),
      },
      needs_review: {
        expectedStatus: "needs_review" as const,
        success: "Member dipindah ke needs review.",
        error: "Gagal ubah ke needs review.",
        run: (profileId: string) => markNeedsReview({ profileId }),
      },
      reject: {
        expectedStatus: "rejected" as const,
        success: "Member berhasil direject.",
        error: "Gagal reject member.",
        run: (profileId: string) => reject({ profileId }),
      },
      ban: {
        expectedStatus: "banned" as const,
        success: "Member berhasil diban.",
        error: "Gagal ban member.",
        run: (profileId: string) => ban({ profileId }),
      },
      restore_pending: {
        expectedStatus: "pending_review" as const,
        success: "Member dikembalikan ke pending review.",
        error: "Gagal restore member.",
        run: (profileId: string) => restorePending({ profileId }),
      },
    };
    return configs[action];
  }

  async function handleBulkVerifyExistingProfiles() {
    const report = result?.rolloutReport;
    if (!report || report.eligibleForBulkVerify <= 0) return;
    const confirmationText = "VERIFY EXISTING PLP MEMBERS";
    const typed = window.prompt(
      `Advanced action. Ketik "${confirmationText}" untuk bulk verify ${report.eligibleForBulkVerify} existing member valid. ` +
        "Gunakan hanya kalau admin yakin data lama sudah valid dan tidak perlu update ulang. Blocked, incomplete, dan profile yang sudah punya memberStatus akan dilewati.",
    );
    if (typed !== confirmationText) {
      toast.error("Bulk verify dibatalkan: teks konfirmasi tidak cocok.");
      return;
    }
    setBusyId("__bulk_verify_existing__");
    try {
      const res = await bulkVerifyExisting({ dryRun: false });
      if (res.ok === true) {
        toast.success(
          `Verified ${res.verifiedCount} existing profiles. Skipped: ${res.skippedBlockedCount} blocked, ${res.skippedIncompleteCount} incomplete, ${res.skippedAlreadyStatusedCount} already statused.${
            res.remainingEligible > 0 ? ` ${res.remainingEligible} remaining.` : ""
          }`,
        );
      }
    } catch (error) {
      console.error(
        "[Member Verification] bulk verify failed",
        buildRouteErrorDiagnostics({
          error,
          adminSessionPresent: getAdminSessionState().present,
          adminSessionValid: getAdminSessionState().valid,
          actionContext: "bulk_verify_existing",
        }),
      );
      toast.error(extractErrorMessage(error, "Gagal bulk verify profile existing."));
    } finally {
      setBusyId(null);
    }
  }

  return { busyId, runAction, runUpdateAction, runMembershipAction, handleBulkVerifyExistingProfiles };
}
