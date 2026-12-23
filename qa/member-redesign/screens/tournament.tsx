// Tournament routes rendered with their real components (harness only).
import { Route as TournamentRoute } from "@/routes/tournament.$tournamentId";
import { Route as PlayerRoute } from "@/routes/tournament.$tournamentId_.player.$participantId";
import { Route as PortalRoute } from "@/routes/t";
import type { Screen } from "../main";

const states = ["verified", "loading", "empty"];
export const screens: Screen[] = [
  { path: "/t", component: PortalRoute.options.component!, states, label: "/t tournaments" },
  {
    path: "/tournament/$tournamentId",
    url: "/tournament/t1",
    component: TournamentRoute.options.component!,
    states,
  },
  {
    path: "/tournament/$tournamentId/player/$participantId",
    url: "/tournament/t1/player/tp1",
    component: PlayerRoute.options.component!,
    states,
  },
];
