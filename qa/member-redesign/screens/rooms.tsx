import { createElement } from "react";
import { Route as JadwalRoute } from "@/routes/jadwal";
import { RoomRegistrationPage } from "@/features/room/RoomRegistrationPage";
import type { Screen } from "../main";

const states = ["verified", "empty", "loading", "error"];
export const screens: Screen[] = [
  { path: "/jadwal", label: "Rooms (/jadwal)", component: JadwalRoute.options.component!, states },
  {
    path: "/room/$roomCode",
    url: "/room/c4g5jm",
    label: "Room detail",
    component: () => createElement(RoomRegistrationPage, { roomCode: "c4g5jm" }),
    states: [...states, "pending"],
  },
];
