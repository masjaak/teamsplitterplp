import { describe, expect, it } from "vitest";
import {
  SUBMISSION_LOCK_PREFIX,
  getSubmissionLockKey,
  readSubmissionLock,
  writeSubmissionLock,
  clearSubmissionLock,
  clearLegacySubmissionLock,
  type SubmissionLock,
} from "./submissionLock";

// ---------------------------------------------------------------------------
// State machine for the per-device lock (regression-test fixture per
// agent_rule.txt). The lock is keyed by (roomCode, roomId) and stores the
// roomCreatedAt to make stale identification possible if Convex re-issues
// an _id with the same code.
//
//   absent                       → present
//     write(roomCode, roomId, lock)
//
//   present (matching roomId)    → present
//     read returns the stored payload
//
//   present (mismatched roomId)  → absent
//     read returns null. Stale by definition — different room instance.
//
//   legacy "plp-submitted-room-<code>" key (no -<roomId>) → absent
//     ignored entirely. clearLegacySubmissionLock(code) removes it.
//
// Bug regression: previously the lock was keyed by roomCode alone. When
// admin deleted a room and recreated with the same custom slug, the old
// browser entry made the NEW room render the submitted state with
// validCount=0. Test "stale lock with same roomCode but different roomId"
// directly reproduces and prevents that.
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
  /** Test helper. */
  has(key: string) {
    return this.store.has(key);
  }
  keys() {
    return Array.from(this.store.keys());
  }
}

const SAMPLE: SubmissionLock = {
  roomId: "j97abc123",
  roomCode: "test-room",
  roomCreatedAt: 1716480000000,
  name: "Asep",
  nickname: "AsepSlebew",
  submittedAt: 1716480001000,
};

describe("getSubmissionLockKey — keyed by both roomCode and roomId", () => {
  it("includes both roomCode and roomId in the key", () => {
    const key = getSubmissionLockKey("test-room", "j97abc123");
    expect(key).toBe(`${SUBMISSION_LOCK_PREFIX}test-room-j97abc123`);
  });

  it("different roomIds yield different keys (regression: collision was the bug)", () => {
    const a = getSubmissionLockKey("test-room", "id-a");
    const b = getSubmissionLockKey("test-room", "id-b");
    expect(a).not.toBe(b);
  });

  it("normalizes roomCode (trim + lowercase) so case/whitespace can't bypass", () => {
    expect(getSubmissionLockKey("  TEST-ROOM ", "id-a")).toBe(
      getSubmissionLockKey("test-room", "id-a"),
    );
  });
});

describe("write + read round-trip — same roomId", () => {
  it("returns the stored payload", () => {
    const s = new FakeStorage();
    writeSubmissionLock("test-room", "j97abc123", SAMPLE, s);
    expect(readSubmissionLock("test-room", "j97abc123", s)).toEqual(SAMPLE);
  });
});

describe("read returns null when roomId mismatches (the actual bug)", () => {
  it("admin deletes room and recreates with same slug → new roomId → form renders", () => {
    const s = new FakeStorage();
    // Old room's lock — same code, OLD id.
    const oldLock: SubmissionLock = { ...SAMPLE, roomId: "old-id" };
    writeSubmissionLock("test-room", "old-id", oldLock, s);
    // The new room reads with the NEW id.
    expect(readSubmissionLock("test-room", "new-id", s)).toBeNull();
  });

  it("read does not delete the unrelated old-room lock (other rooms still safe)", () => {
    const s = new FakeStorage();
    const oldLock: SubmissionLock = { ...SAMPLE, roomId: "old-id" };
    writeSubmissionLock("test-room", "old-id", oldLock, s);
    readSubmissionLock("test-room", "new-id", s);
    expect(s.has(getSubmissionLockKey("test-room", "old-id"))).toBe(true);
  });
});

describe("legacy plain-roomCode key — ignored + clearable", () => {
  // The legacy format was `plp-submitted-room-<code>` with no roomId.
  it("readSubmissionLock for a NEW room ignores any legacy plain-code entry", () => {
    const s = new FakeStorage();
    s.setItem(
      `${SUBMISSION_LOCK_PREFIX}test-room`,
      JSON.stringify({
        name: "Old",
        nickname: "Old",
        submittedAt: 1,
      }),
    );
    // No write for the new room → read should return null even though the
    // legacy key exists.
    expect(readSubmissionLock("test-room", "new-id", s)).toBeNull();
  });

  it("clearLegacySubmissionLock removes only the legacy plain-code key", () => {
    const s = new FakeStorage();
    s.setItem(
      `${SUBMISSION_LOCK_PREFIX}test-room`,
      JSON.stringify({ name: "x", nickname: "x", submittedAt: 1 }),
    );
    const currentLock: SubmissionLock = { ...SAMPLE, roomId: "id-current" };
    writeSubmissionLock("test-room", "id-current", currentLock, s);

    clearLegacySubmissionLock("test-room", s);

    expect(s.has(`${SUBMISSION_LOCK_PREFIX}test-room`)).toBe(false);
    // current-room lock untouched.
    expect(s.has(getSubmissionLockKey("test-room", "id-current"))).toBe(true);
  });

  it("clearLegacySubmissionLock is a no-op when no legacy key exists", () => {
    const s = new FakeStorage();
    expect(() => clearLegacySubmissionLock("test-room", s)).not.toThrow();
  });
});

describe("clearSubmissionLock — current room only", () => {
  it("removes only the (roomCode, roomId) pair, not other rooms", () => {
    const s = new FakeStorage();
    writeSubmissionLock("test-room", "id-a", SAMPLE, s);
    writeSubmissionLock("other", "id-b", { ...SAMPLE, roomId: "id-b", roomCode: "other" }, s);
    clearSubmissionLock("test-room", "id-a", s);
    expect(readSubmissionLock("test-room", "id-a", s)).toBeNull();
    expect(readSubmissionLock("other", "id-b", s)).not.toBeNull();
  });
});

describe("defense in depth — invalid payloads / flaky storage do not lock users out", () => {
  it("rejects writes with empty nickname (does not lock the user out spuriously)", () => {
    const s = new FakeStorage();
    writeSubmissionLock(
      "test-room",
      "id-a",
      { ...SAMPLE, nickname: "" },
      s,
    );
    expect(readSubmissionLock("test-room", "id-a", s)).toBeNull();
  });

  it("rejects writes with empty roomId / roomCode (defensive)", () => {
    const s = new FakeStorage();
    writeSubmissionLock("test-room", "id-a", { ...SAMPLE, roomId: "" }, s);
    expect(readSubmissionLock("test-room", "id-a", s)).toBeNull();
    writeSubmissionLock("test-room", "id-a", { ...SAMPLE, roomCode: "" }, s);
    expect(readSubmissionLock("test-room", "id-a", s)).toBeNull();
  });

  it("returns null on malformed JSON without throwing", () => {
    const s = new FakeStorage();
    s.setItem(getSubmissionLockKey("test-room", "id-a"), "{not json");
    expect(readSubmissionLock("test-room", "id-a", s)).toBeNull();
  });

  it("storage that throws on setItem (Safari private mode) does not crash", () => {
    const angry = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
      removeItem: () => {},
    };
    expect(() =>
      writeSubmissionLock("test-room", "id-a", SAMPLE, angry),
    ).not.toThrow();
  });
});
