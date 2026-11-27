import { Route as HistoryRoute } from "@/routes/history";
import { MemberMapPage } from "@/features/member-map/MemberMapPage";
import type { Screen } from "../main";

const states = ["verified", "empty", "loading", "error"];
export const screens: Screen[] = [
  { path: "/map", label: "Map (/map)", component: MemberMapPage, states },
  {
    path: "/history",
    label: "History (/history)",
    component: HistoryRoute.options.component!,
    states,
  },
];
