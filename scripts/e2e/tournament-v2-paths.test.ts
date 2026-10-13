import { describe, expect, it } from "vitest";
import { isTournamentDetailPath } from "./tournament-v2-paths";

describe("Tournament V2 admin detail route", () => {
  it("does not treat the create route as a tournament ID", () => {
    expect(isTournamentDetailPath("/admin/tournaments/new")).toBe(false);
  });

  it("accepts a concrete tournament ID route", () => {
    expect(isTournamentDetailPath("/admin/tournaments/sn7ecazjyye16vnptsg13ypwg58g5pa6")).toBe(
      true,
    );
  });
});
