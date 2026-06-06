import { describe, it, expect, beforeEach } from "vitest";
import {
  readManualPool,
  writeManualPool,
  clearManualPool,
  getManualPoolKey,
  MANUAL_POOL_PREFIX,
  type StorageLike,
} from "./manual-pool-store";

// ---------------------------------------------------------------------------
// State machine: per-room manual team-pool localStorage
// ---------------------------------------------------------------------------
//
// Admin's Tournament Builder lets them type team names that aren't yet in
// the registered-teams or branded-teams pools. Without persistence, those
// typed names vanish on every page refresh. The pool is per-room so two
// concurrent rooms don't share each other's manual entries.
//
// Transitions (each tested below):
//   absent ── write(roomCode, [...]) ──→ present
//   present (valid JSON array of strings) → read returns trimmed/dedup names
//   present (corrupt JSON / wrong shape)  → read returns []  (defensive)
//   write([])                              → clears the entry  (no empty key)
//   clear(roomCode)                        → removes the key
//   different rooms                        → independent keys

class MemoryStorage implements StorageLike {
  store = new Map<string, string>();
  getItem(k: string) {
    return this.store.has(k) ? (this.store.get(k) as string) : null;
  }
  setItem(k: string, v: string) {
    this.store.set(k, v);
  }
  removeItem(k: string) {
    this.store.delete(k);
  }
}

class ThrowingStorage implements StorageLike {
  getItem(_key: string): string | null {
    throw new Error("denied");
  }
  setItem(_key: string, _value: string): void {
    throw new Error("quota");
  }
  removeItem(_key: string): void {
    throw new Error("denied");
  }
}

let storage: MemoryStorage;
beforeEach(() => {
  storage = new MemoryStorage();
});

describe("getManualPoolKey", () => {
  it("uses prefix + lowercased trimmed roomCode", () => {
    expect(getManualPoolKey("  RoomA  ")).toBe(
      `${MANUAL_POOL_PREFIX}rooma`,
    );
  });
});

describe("readManualPool", () => {
  it("returns [] when key is absent", () => {
    expect(readManualPool("ROOMA", storage)).toEqual([]);
  });

  it("returns the persisted names when JSON is a string array", () => {
    storage.setItem(
      getManualPoolKey("ROOMA"),
      JSON.stringify(["Alpha", "Bravo"]),
    );
    expect(readManualPool("ROOMA", storage)).toEqual(["Alpha", "Bravo"]);
  });

  it("returns [] on malformed JSON", () => {
    storage.setItem(getManualPoolKey("ROOMA"), "{not json");
    expect(readManualPool("ROOMA", storage)).toEqual([]);
  });

  it("returns [] when JSON is not an array of strings", () => {
    storage.setItem(getManualPoolKey("ROOMA"), JSON.stringify({ x: 1 }));
    expect(readManualPool("ROOMA", storage)).toEqual([]);
    storage.setItem(getManualPoolKey("ROOMA"), JSON.stringify([1, 2, 3]));
    expect(readManualPool("ROOMA", storage)).toEqual([]);
    storage.setItem(
      getManualPoolKey("ROOMA"),
      JSON.stringify(["ok", null, "still-bad"]),
    );
    expect(readManualPool("ROOMA", storage)).toEqual([]);
  });

  it("survives storage.getItem throwing (Safari Private Mode style)", () => {
    expect(readManualPool("ROOMA", new ThrowingStorage())).toEqual([]);
  });

  it("filters out empty / whitespace-only entries when reading", () => {
    storage.setItem(
      getManualPoolKey("ROOMA"),
      JSON.stringify(["Alpha", "", "   ", "Bravo"]),
    );
    expect(readManualPool("ROOMA", storage)).toEqual(["Alpha", "Bravo"]);
  });
});

describe("writeManualPool", () => {
  it("writes the JSON array to the per-room key", () => {
    writeManualPool("ROOMA", ["Alpha", "Bravo"], storage);
    const raw = storage.getItem(getManualPoolKey("ROOMA"));
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!)).toEqual(["Alpha", "Bravo"]);
  });

  it("trims and deduplicates names case-insensitively, preserving first occurrence order", () => {
    writeManualPool(
      "ROOMA",
      ["  Alpha ", "alpha", "Bravo", "BRAVO", "Charlie"],
      storage,
    );
    expect(readManualPool("ROOMA", storage)).toEqual([
      "Alpha",
      "Bravo",
      "Charlie",
    ]);
  });

  it("filters out empty strings rather than persisting them", () => {
    writeManualPool("ROOMA", ["", "  ", "Alpha"], storage);
    expect(readManualPool("ROOMA", storage)).toEqual(["Alpha"]);
  });

  it("clears the key when writing an empty / all-whitespace list", () => {
    writeManualPool("ROOMA", ["Alpha"], storage);
    expect(storage.getItem(getManualPoolKey("ROOMA"))).not.toBeNull();
    writeManualPool("ROOMA", [], storage);
    expect(storage.getItem(getManualPoolKey("ROOMA"))).toBeNull();
    writeManualPool("ROOMA", ["Beta"], storage);
    writeManualPool("ROOMA", ["", "  "], storage);
    expect(storage.getItem(getManualPoolKey("ROOMA"))).toBeNull();
  });

  it("survives storage.setItem throwing (QuotaExceeded etc.)", () => {
    expect(() =>
      writeManualPool("ROOMA", ["A"], new ThrowingStorage()),
    ).not.toThrow();
  });

  it("isolates rooms — writes to ROOMA do not leak into ROOMB", () => {
    writeManualPool("ROOMA", ["Alpha"], storage);
    writeManualPool("ROOMB", ["Bravo"], storage);
    expect(readManualPool("ROOMA", storage)).toEqual(["Alpha"]);
    expect(readManualPool("ROOMB", storage)).toEqual(["Bravo"]);
  });

  it("treats roomCode case-insensitively (so 'rooma' and 'ROOMA' share storage)", () => {
    writeManualPool("ROOMA", ["Alpha"], storage);
    expect(readManualPool("rooma", storage)).toEqual(["Alpha"]);
  });
});

describe("clearManualPool", () => {
  it("removes the per-room key", () => {
    writeManualPool("ROOMA", ["Alpha"], storage);
    clearManualPool("ROOMA", storage);
    expect(storage.getItem(getManualPoolKey("ROOMA"))).toBeNull();
    expect(readManualPool("ROOMA", storage)).toEqual([]);
  });

  it("is a no-op when there's nothing to clear", () => {
    expect(() => clearManualPool("ROOMA", storage)).not.toThrow();
    expect(readManualPool("ROOMA", storage)).toEqual([]);
  });

  it("survives storage.removeItem throwing", () => {
    expect(() =>
      clearManualPool("ROOMA", new ThrowingStorage()),
    ).not.toThrow();
  });
});
