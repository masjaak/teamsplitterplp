import { BracketMatchContent } from "@/features/admin/bracket/BracketMatchSection";
import type { Screen } from "../main";

// Uses tournaments:list from admin-tournaments.tsx and rooms:listRooms from areas/tournament.ts.
export const screens: Screen[] = [
  {
    path: "/admin-bracket-match",
    component: BracketMatchContent,
    states: ["verified", "loading"],
    bare: true,
  },
];
