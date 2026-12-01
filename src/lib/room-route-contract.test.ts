import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ROOM_ALIAS_NAVIGATION, Route as RoomAliasRoute } from "../routes/room_";

const aliasSource = readFileSync("src/routes/room_.tsx", "utf8");
const routeTreeSource = readFileSync("src/routeTree.gen.ts", "utf8");

describe("/room route contract", () => {
  it("uses a client-router replace navigation and preserves search", () => {
    expect(ROOM_ALIAS_NAVIGATION).toEqual({
      to: "/jadwal",
      search: true,
      replace: true,
    });
    expect(RoomAliasRoute.options.beforeLoad).toBeUndefined();
    expect(RoomAliasRoute.options.component).toBeTypeOf("function");
    expect(aliasSource).toContain("<Navigate {...ROOM_ALIAS_NAVIGATION} />");
    expect(aliasSource).not.toMatch(/window\.location|location\.href|location\.replace/);
  });

  it("keeps the alias and dynamic detail as separate root routes", () => {
    expect(routeTreeSource).toMatch(
      /id: '\/room_',\n\s+path: '\/room',\n\s+getParentRoute: \(\) => rootRouteImport/,
    );
    expect(routeTreeSource).toMatch(
      /id: '\/room\/\$roomCode',\n\s+path: '\/room\/\$roomCode',\n\s+getParentRoute: \(\) => rootRouteImport/,
    );
  });
});

describe("public room presentation boundary", () => {
  const route = readFileSync("src/routes/room.$roomCode.tsx", "utf8");
  const page = readFileSync("src/features/room/RoomRegistrationPage.tsx", "utf8");

  it("provides member CSS scope for signed-out and authenticated entry", () => {
    expect(route).toContain('className="plp-m-scope"');
  });

  // Unknown mode waits; squad uses published hub rosters; individual retains legacy players.
  it("admits the legacy player roster only after individual mode resolves", () => {
    expect(page).toContain('{tournamentSummary !== undefined && !isSquadEvent && players && (');
  });
});

it("keeps direct registration buttons at control height in column panels", () => {
  const css = readFileSync("src/styles/member/rooms.css", "utf8");
  expect(css).toMatch(/\.plp-m-reg-panel > \.plp-m-btn\s*\{\s*flex: 0 0 auto;/);
});
