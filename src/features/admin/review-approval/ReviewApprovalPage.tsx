import { getAdminToken, getSupabaseAdminToken } from "@/lib/admin-auth";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevPublicReviewsEnabled,
} from "@/lib/plp-supabase-dev-config";
import { useReviewApproval } from "./useReviewApproval";
import { useSupabaseReviewApproval } from "./useSupabaseReviewApproval";
import { ReviewApprovalPanel } from "./ReviewApprovalPanel";

export function ReviewApprovalPage() {
  const env = getSupabaseDevRoomsEnvFromVite();
  const adminToken =
    typeof window === "undefined"
      ? null
      : isSupabaseDevPublicReviewsEnabled(env)
        ? getSupabaseAdminToken()
        : getAdminToken();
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

      {isSupabaseDevPublicReviewsEnabled(env) ? (
        <SupabaseReviewApproval adminToken={adminToken} />
      ) : (
        <ConvexReviewApproval adminToken={adminToken} />
      )}
    </section>
  );
}

function SupabaseReviewApproval({ adminToken }: { adminToken: string | null }) {
  return <ReviewApprovalPanel state={useSupabaseReviewApproval(adminToken, true)} />;
}

function ConvexReviewApproval({ adminToken }: { adminToken: string | null }) {
  return <ReviewApprovalPanel state={useReviewApproval(adminToken, true)} />;
}
