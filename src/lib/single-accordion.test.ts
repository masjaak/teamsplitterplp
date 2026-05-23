import { describe, expect, it } from "vitest";
import { nextExpandedId } from "./single-accordion";

// Single-accordion state machine — used by Daftar Player and any other
// list that should keep at most one row open at a time.
//
//   States:    Collapsed         (no row open, expandedId = null)
//              OpenX             (row X is open, expandedId = "X")
//
//   Events:    Click(target)     (user taps a row's header)
//
//   Transitions:
//     Collapsed --Click(X)--> OpenX
//     OpenX     --Click(X)--> Collapsed       (toggle off)
//     OpenX     --Click(Y)--> OpenY           (switch)
//
//   Guard:     none — every event is valid

describe("nextExpandedId — single-open accordion state machine", () => {
  it("opens a row when nothing is open", () => {
    expect(nextExpandedId(null, "team-a")).toBe("team-a");
  });

  it("closes the currently-open row when its header is tapped", () => {
    expect(nextExpandedId("team-a", "team-a")).toBeNull();
  });

  it("switches to a different row when another header is tapped", () => {
    expect(nextExpandedId("team-a", "team-b")).toBe("team-b");
  });

  it("closes when target is null", () => {
    expect(nextExpandedId("team-a", null)).toBeNull();
    expect(nextExpandedId(null, null)).toBeNull();
  });

  it("never opens two rows simultaneously (regression)", () => {
    // Sequence: open A → switch to B → switch to C → close C
    let s: string | null = null;
    s = nextExpandedId(s, "A");
    expect(s).toBe("A");
    s = nextExpandedId(s, "B");
    expect(s).toBe("B");
    s = nextExpandedId(s, "C");
    expect(s).toBe("C");
    s = nextExpandedId(s, "C");
    expect(s).toBeNull();
  });

  it("is a pure function (no hidden state)", () => {
    // Calling twice with the same inputs gives the same output.
    const a = nextExpandedId("foo", "bar");
    const b = nextExpandedId("foo", "bar");
    expect(a).toBe(b);
  });
});
