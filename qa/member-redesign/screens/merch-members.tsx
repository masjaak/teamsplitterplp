import type { ComponentType } from "react";
import { Route as MembersRoute } from "@/routes/members";
import type { Screen } from "../main";

// Merch is a public landing route (unchanged); only /members is a member extension.
export const screens: Screen[] = [
  {
    path: "/members",
    component: MembersRoute.options.component as ComponentType,
    states: ["verified", "loading", "empty", "error"],
    bare: true,
  },
];
