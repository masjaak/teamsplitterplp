import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { toast } from "sonner";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { useReviewApproval } from "@/features/admin/review-approval/useReviewApproval";
import { ReviewApprovalPanel } from "@/features/admin/review-approval/ReviewApprovalPanel";
import { groupLandingAssets, type LandingContentView } from "./model";
import { LandingAssetsPanel } from "./components/LandingAssetsPanel";

export function LandingContentAdminSection({
  view,
  onViewChange,
  showViewSwitcher = true,
}: {
  view: LandingContentView;
  onViewChange: (view: LandingContentView) => void;
  showViewSwitcher?: boolean;
}) {
  const adminToken = typeof window !== "undefined" ? getAdminToken() : null;
  const adminLandingData = useQuery(
    api.landingAssets.listAdmin,
    adminToken && view === "landing-assets" ? { adminToken } : "skip",
  );

  const assets = adminLandingData?.sections;
  const upcomingEventSlides = adminLandingData?.upcomingEventSlides ?? [];
  const upcomingEventInitialization = useQuery(
    api.landingAssets.getUpcomingEventInitializationStatus,
    adminToken && view === "landing-assets" ? { adminToken } : "skip",
  );
  const initializeUpcomingEventSlides = useMutation(api.landingAssets.initializeUpcomingEventSlides);
  const initializationRequestedRef = useRef(false);
  const reviewState = useReviewApproval(adminToken, view === "review-approval");
  const { reviewCounts } = reviewState;

  const groupedAssets = useMemo(() => groupLandingAssets(assets), [assets]);

  useEffect(() => {
    if (
      !adminToken ||
      view !== "landing-assets" ||
      upcomingEventInitialization?.initialized !== false ||
      initializationRequestedRef.current
    ) {
      return;
    }
    initializationRequestedRef.current = true;
    void initializeUpcomingEventSlides({ adminToken }).catch((err) => {
      initializationRequestedRef.current = false;
      toast.error(extractErrorMessage(err, "Gagal menyiapkan slide Upcoming Event lama."));
    });
  }, [adminToken, initializeUpcomingEventSlides, upcomingEventInitialization, view]);

  return (
    <section className="soft-card mb-6 p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{view === "landing-assets" ? "Settings" : "Komunikasi"}</p>
          <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">
            {view === "landing-assets" ? "Landing Assets" : "Review Approval"}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">
            {view === "landing-assets"
              ? "Kelola visual dan copy pendek untuk public landing page."
              : "Approve, reject, dan atur review mana yang tampil di landing page."}
          </p>
        </div>
        {showViewSwitcher ? (
          <div className="flex flex-wrap gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
            <button
              type="button"
              onClick={() => onViewChange("landing-assets")}
              className={`rounded-full border px-3 py-1 ${
                view === "landing-assets"
                  ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                  : "border-[var(--line)] bg-[var(--surface-frame)]"
              }`}
            >
              Landing Assets
            </button>
            <button
              type="button"
              onClick={() => onViewChange("review-approval")}
              className={`rounded-full border px-3 py-1 ${
                view === "review-approval"
                  ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                  : "border-[var(--line)] bg-[var(--surface-frame)]"
              }`}
            >
              Review Approval
              {reviewCounts.pending > 0 ? ` · ${reviewCounts.pending} pending` : ""}
            </button>
          </div>
        ) : null}
      </div>

      {view === "landing-assets" ? (
        <LandingAssetsPanel
          adminToken={adminToken}
          assets={assets}
          upcomingEventSlides={upcomingEventSlides}
          groupedAssets={groupedAssets}
          initializing={upcomingEventInitialization?.initialized === false}
        />
      ) : (
        <ReviewApprovalPanel state={reviewState} />
      )}
    </section>
  );
}
