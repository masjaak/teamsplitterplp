import { CommunityForm } from "@/features/admin/community/CommunityForm";
import { HermesOpsContent } from "@/features/admin/hermes/HermesOpsPage";
import { LandingAssetsPage } from "@/features/admin/landing/LandingAssetsPage";
import "@/features/admin/shared/shell/adminDesign.css";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["community:getAdminCommunitySettings"] = {
  introText: "Konten resmi komunitas contoh",
  sosmedLinks: [],
  championShowcases: [],
  upcomingEvents: [],
};
fixtures["landingAssets:listAdmin"] = {
  sections: ["Foto komunitas contoh dengan judul panjang", "Preview aplikasi contoh"].map(
    (title, n) => ({
      slotKey: `slot_${n}`,
      title,
      label: title,
      section: n ? "PLP Apps" : "Community",
      isActive: n === 0,
      hasImage: false,
      imageUrl: null,
      altText: "",
      caption: "",
    }),
  ),
  upcomingEventSlides: [],
};
fixtures["landingAssets:getUpcomingEventInitializationStatus"] = { initialized: true };
fixtures["hermesOps:getOps"] = {
  agent: {
    agentId: "contoh",
    name: "Hermes contoh",
    environment: "fixture",
    version: "0.0",
    capabilities: [],
    lastHeartbeatAt: null,
    whatsappConnected: true,
    queueDepth: 0,
    lastActivityAt: null,
    lastActivityType: null,
    runtimeStartedAt: null,
    opsHealth: null,
    tournamentOps: null,
  },
  runtimeHealth: "unknown",
  heartbeatAgeMs: null,
  features: [],
  events: [],
};

const frame = (child: React.ReactNode) => (
  <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-4 text-[var(--ink)] md:p-8">
    {child}
  </main>
);

export const screens: Screen[] = [
  { path: "/admin-community", component: () => frame(<CommunityForm />), bare: true },
  { path: "/admin-landing", component: () => frame(<LandingAssetsPage />), bare: true },
  { path: "/admin-hermes", component: () => frame(<HermesOpsContent />), bare: true },
];
