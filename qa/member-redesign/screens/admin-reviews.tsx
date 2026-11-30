import { ReviewApprovalPage } from "@/features/admin/review-approval/ReviewApprovalPage";
import "@/features/admin/shared/shell/adminDesign.css";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["publicReviews:listForAdmin"] = [
  {
    _id: "fixture-review",
    reviewId: "fixture-review",
    displayName: "Contoh review (fixture)",
    roleLabel: "MEMBER PLP",
    reviewText: "Isi review ditampilkan lengkap agar keputusan moderasi memiliki konteks.",
    consentPublic: true,
    status: "pending",
    adminStatus: "pending",
    isVisible: false,
    active: false,
    createdAt: 1,
    updatedAt: 1,
  },
];

function Reviews() {
  return (
    <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-4 text-[var(--ink)] md:p-8">
      <ReviewApprovalPage />
    </main>
  );
}

export const screens: Screen[] = [
  {
    path: "/admin-reviews",
    component: Reviews,
    states: ["verified", "loading", "error"],
    bare: true,
  },
];
