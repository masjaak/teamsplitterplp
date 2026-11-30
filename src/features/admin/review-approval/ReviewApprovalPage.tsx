import { getAdminToken } from "@/lib/admin-auth";
import { useReviewApproval } from "./useReviewApproval";
import { ReviewApprovalPanel } from "./ReviewApprovalPanel";

export function ReviewApprovalPage() {
  const adminToken = typeof window !== "undefined" ? getAdminToken() : null;
  const reviewState = useReviewApproval(adminToken, true);

  return (
    <section className="space-y-6 font-['PLP_Member_Interface']">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-['PLP_Member_Display'] text-[26px] font-bold text-[var(--ink)] sm:text-[32px]">
            Moderasi review
          </h2>
        </div>
      </div>

      <ReviewApprovalPanel state={reviewState} />
    </section>
  );
}
