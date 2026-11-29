import { describe, expect, it } from "vitest";
import { moveToGroup } from "./groupMove";

const people = ["a", "b", "c", "d"].map((_id) => ({ _id }));

describe("moveToGroup", () => {
  it("moves freely while the source group keeps two", () => {
    const groups = [
      { name: "A", participantIds: ["a", "b", "c"] },
      { name: "B", participantIds: ["d"] },
    ];
    expect(Object.fromEntries(moveToGroup(groups, people, "a", "B"))).toEqual({
      a: "B",
      b: "A",
      c: "A",
      d: "B",
    });
  });
  it("swaps one member back when the source group would drop below two", () => {
    const groups = [
      { name: "A", participantIds: ["a", "b"] },
      { name: "B", participantIds: ["c", "d"] },
    ];
    expect(Object.fromEntries(moveToGroup(groups, people, "a", "B"))).toEqual({
      a: "B",
      b: "A",
      c: "A",
      d: "B",
    });
  });
});
