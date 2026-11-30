import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { toast } from "sonner";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { groupLandingAssets, visibleLandingAssets } from "./model";
import { AdminPageHeader } from "../shared/AdminPage";
import { LandingAssetsPanel } from "./components/LandingAssetsPanel";

export function LandingAssetsPage() {
  const adminToken = typeof window !== "undefined" ? getAdminToken() : null;
  const adminLandingData = useQuery(
    api.landingAssets.listAdmin,
    adminToken ? { adminToken } : "skip",
  );

  const assets = useMemo(
    () => visibleLandingAssets(adminLandingData?.sections),
    [adminLandingData?.sections],
  );
  const upcomingEventSlides = adminLandingData?.upcomingEventSlides ?? [];
  const upcomingEventInitialization = useQuery(
    api.landingAssets.getUpcomingEventInitializationStatus,
    adminToken ? { adminToken } : "skip",
  );
  const initializeUpcomingEventSlides = useMutation(
    api.landingAssets.initializeUpcomingEventSlides,
  );
  const initializationRequestedRef = useRef(false);

  const groupedAssets = useMemo(() => groupLandingAssets(assets), [assets]);

  useEffect(() => {
    if (
      !adminToken ||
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
  }, [adminToken, initializeUpcomingEventSlides, upcomingEventInitialization]);

  return (
    <section className="mb-6 space-y-6">
      <AdminPageHeader
        title="Landing Assets"
        description="Kelola visual dan copy pendek untuk public landing page."
      />

      <LandingAssetsPanel
        adminToken={adminToken}
        assets={assets}
        upcomingEventSlides={upcomingEventSlides}
        groupedAssets={groupedAssets}
        initializing={upcomingEventInitialization?.initialized === false}
      />
    </section>
  );
}
