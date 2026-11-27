import { Route as HistoryRoute } from "@/routes/history";
import { Route as DistributionMapRoute } from "@/routes/distribution-map";
import { MemberMapPage } from "@/features/member-map/MemberMapPage";
import type { Screen } from "../main";

const states = ["verified", "empty", "loading", "error"];
export const screens: Screen[] = [
  { path: "/map", label: "Map (/map)", component: MemberMapPage, states },
  {
    path: "/distribution-map",
    label: "Public distribution map (/distribution-map)",
    component: DistributionMapRoute.options.component!,
    states: ["verified"],
    bare: true,
  },
  {
    path: "/history",
    label: "History (/history)",
    component: HistoryRoute.options.component!,
    states,
  },
];
