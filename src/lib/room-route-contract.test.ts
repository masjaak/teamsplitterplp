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
