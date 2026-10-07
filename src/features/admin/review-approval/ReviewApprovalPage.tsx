import { getAdminToken } from "@/lib/admin-auth";
import { useReviewApproval } from "./useReviewApproval";
import { ReviewApprovalPanel } from "./ReviewApprovalPanel";

export function ReviewApprovalPage() {
  const adminToken = typeof window !== "undefined" ? getAdminToken() : null;
  const reviewState = useReviewApproval(adminToken, true);

  return (
    <section className="soft-card mb-6 p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Komunikasi</p>
          <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">Review Approval</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">
            Approve, reject, dan atur review mana yang tampil di landing page.
          </p>
        </div>
      </div>

      <ReviewApprovalPanel state={reviewState} />
    </section>
  );
}
