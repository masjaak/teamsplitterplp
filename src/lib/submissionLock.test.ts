import { describe, expect, it } from "vitest";
import {
  SUBMISSION_LOCK_PREFIX,
  getSubmissionLockKey,
  readSubmissionLock,
  writeSubmissionLock,
  clearSubmissionLock,
  type SubmissionLock,
} from "./submissionLock";

// ---------------------------------------------------------------------------
// State machine fixture (per agent_rule.txt):
//
//   For each roomCode, the per-device lock is one of:
//     - absent  (user has not submitted yet on this device)
//     - present (user has submitted; localStorage entry holds nickname etc.)
//
//   Transitions:
//     absent  → present   on writeSubmissionLock
//     present → absent    on clearSubmissionLock
//     absent  → absent    if writeSubmissionLock receives an invalid payload
//                         (defense in depth — should never happen but never
//                          throws either, never blocks the user)
//
//   Locks are scoped per roomCode. A lock for room "abc" must not collide
//   with a lock for room "xyz".
// ---------------------------------------------------------------------------

class FakeStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

const SAMPLE: SubmissionLock = {
  name: "Asep",
  nickname: "AsepSlebew",
  submittedAt: 1716480000000,
};

describe("getSubmissionLockKey — namespaced per room", () => {
  it("uses the documented prefix", () => {
    expect(getSubmissionLockKey("abc")).toBe(`${SUBMISSION_LOCK_PREFIX}abc`);
  });

  it("different room codes get different keys", () => {
    expect(getSubmissionLockKey("abc")).not.toBe(getSubmissionLockKey("xyz"));
  });

  it("normalizes the room code (trim, lowercase) so case/whitespace can't bypass the lock", () => {
    expect(getSubmissionLockKey("  ABC ")).toBe(getSubmissionLockKey("abc"));
  });
});

describe("readSubmissionLock — absent state", () => {
  it("returns null when nothing is stored", () => {
    const s = new FakeStorage();
    expect(readSubmissionLock("abc", s)).toBeNull();
  });

  it("returns null when stored value is malformed JSON", () => {
    const s = new FakeStorage();
    s.setItem(getSubmissionLockKey("abc"), "{not json");
    expect(readSubmissionLock("abc", s)).toBeNull();
  });

  it("returns null when stored value is JSON but not a lock-shaped object", () => {
    const s = new FakeStorage();
    s.setItem(getSubmissionLockKey("abc"), JSON.stringify({ foo: "bar" }));
    expect(readSubmissionLock("abc", s)).toBeNull();
  });
});

describe("writeSubmissionLock + readSubmissionLock — happy path round-trip", () => {
  it("writes and reads back the payload", () => {
    const s = new FakeStorage();
    writeSubmissionLock("abc", SAMPLE, s);
    expect(readSubmissionLock("abc", s)).toEqual(SAMPLE);
  });

  it("preserves optional playerId when present", () => {
    const s = new FakeStorage();
    const withId: SubmissionLock = { ...SAMPLE, playerId: "player-1" };
    writeSubmissionLock("abc", withId, s);
    expect(readSubmissionLock("abc", s)).toEqual(withId);
  });

  it("locks are scoped per room — writing one does not affect another", () => {
    const s = new FakeStorage();
    writeSubmissionLock("room-a", SAMPLE, s);
    expect(readSubmissionLock("room-a", s)).toEqual(SAMPLE);
    expect(readSubmissionLock("room-b", s)).toBeNull();
  });
});

describe("clearSubmissionLock — return to absent", () => {
  it("removes a previously written lock", () => {
    const s = new FakeStorage();
    writeSubmissionLock("abc", SAMPLE, s);
    clearSubmissionLock("abc", s);
    expect(readSubmissionLock("abc", s)).toBeNull();
  });

  it("is a no-op when no lock is set (does not throw)", () => {
    const s = new FakeStorage();
    expect(() => clearSubmissionLock("abc", s)).not.toThrow();
  });
});

describe("defense in depth — invalid payloads are rejected silently", () => {
  it("ignores writes with empty nickname (does not lock the user out spuriously)", () => {
    const s = new FakeStorage();
    writeSubmissionLock(
      "abc",
      { name: "Asep", nickname: "", submittedAt: 1 },
      s,
    );
    expect(readSubmissionLock("abc", s)).toBeNull();
  });

  it("ignores writes when the storage backend throws (Safari private mode etc.)", () => {
    // Simulate a Storage that always throws on setItem.
    const angry = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
      removeItem: () => {},
    };
    expect(() => writeSubmissionLock("abc", SAMPLE, angry)).not.toThrow();
  });
});
