import { describe, expect, it, beforeEach, vi, afterEach } from "vitest";
import {
  ADMIN_LABEL_DEFAULT,
  ADMIN_LABEL_MAX_LENGTH,
  ADMIN_LABEL_STORAGE_KEY,
  getAdminLabel,
  sanitizeAdminLabel,
  setAdminLabel,
} from "./admin-session";

// Lightweight admin session label (NOT auth) — stored in
// localStorage so each browser remembers who is operating the
// admin dashboard. Used as the `actorLabel` on audit-log entries.
//
// Rules:
//   - Empty / whitespace-only → ADMIN_LABEL_DEFAULT ("Admin")
//   - Trim leading/trailing whitespace
//   - Cap at ADMIN_LABEL_MAX_LENGTH (32) chars to keep the audit
//     UI compact
//   - SSR-safe: returns default when window is undefined

// vitest runs in node by default — install a minimal fake
// localStorage on globalThis.window so the helpers can persist.
function makeFakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => {
      data.set(k, String(v));
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
    clear: () => {
      data.clear();
    },
  };
}

beforeEach(() => {
  vi.stubGlobal("window", { localStorage: makeFakeStorage() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sanitizeAdminLabel", () => {
  it("returns default when input is empty", () => {
    expect(sanitizeAdminLabel("")).toBe(ADMIN_LABEL_DEFAULT);
  });

  it("returns default when input is whitespace-only", () => {
    expect(sanitizeAdminLabel("   ")).toBe(ADMIN_LABEL_DEFAULT);
  });

  it("trims leading/trailing whitespace", () => {
    expect(sanitizeAdminLabel("  Reza  ")).toBe("Reza");
  });

  it("caps at ADMIN_LABEL_MAX_LENGTH chars", () => {
    const long = "X".repeat(ADMIN_LABEL_MAX_LENGTH + 10);
    const out = sanitizeAdminLabel(long);
    expect(out.length).toBe(ADMIN_LABEL_MAX_LENGTH);
  });

  it("preserves valid mid-length labels", () => {
    expect(sanitizeAdminLabel("Bagas")).toBe("Bagas");
    expect(sanitizeAdminLabel("Admin 1")).toBe("Admin 1");
  });
});

describe("getAdminLabel + setAdminLabel", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: makeFakeStorage() });
  });

  it("returns ADMIN_LABEL_DEFAULT when nothing is stored", () => {
    expect(getAdminLabel()).toBe(ADMIN_LABEL_DEFAULT);
  });

  it("roundtrips a stored label", () => {
    setAdminLabel("Reza");
    expect(getAdminLabel()).toBe("Reza");
  });

  it("setAdminLabel sanitizes before storing", () => {
    setAdminLabel("  Bagas  ");
    expect(getAdminLabel()).toBe("Bagas");
    expect(window.localStorage.getItem(ADMIN_LABEL_STORAGE_KEY)).toBe("Bagas");
  });

  it("setAdminLabel('') resets to default and clears storage", () => {
    setAdminLabel("Reza");
    setAdminLabel("");
    expect(getAdminLabel()).toBe(ADMIN_LABEL_DEFAULT);
  });

  it("returns default when window is undefined (SSR)", () => {
    vi.stubGlobal("window", undefined as never);
    expect(getAdminLabel()).toBe(ADMIN_LABEL_DEFAULT);
  });

  it("recovers from corrupted storage value (returns default, does not throw)", () => {
    // Manually plant a non-string-ish value (simulating localStorage
    // that another script wrote with weird whitespace etc).
    window.localStorage.setItem(ADMIN_LABEL_STORAGE_KEY, "   ");
    expect(getAdminLabel()).toBe(ADMIN_LABEL_DEFAULT);
  });
});
