import { PlpLoadingScreen, PlpSplash } from "@/components/PlpLoadingScreen";
import type { Screen } from "../main";

export const screens: Screen[] = [
  { path: "/__splash", label: "Boot splash", component: PlpSplash, bare: true },
  {
    path: "/__loader",
    label: "In-app loader",
    component: () => <PlpLoadingScreen message="Ngecek profil lu Pak..." />,
    bare: true,
  },
];
