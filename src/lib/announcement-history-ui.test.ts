import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/admin_.announcements.tsx", "utf8");

describe("announcement history mobile and accessibility contract", () => {
  it("keeps history bounded, lazy, locally retryable, and mobile-safe", () => {
    expect(source).toContain("limit: 50");
    expect(source).toContain("if (!expanded || !adminToken) return");
    expect(source).toContain("setDeliveryRetry");
    expect(source).toContain("Coba lagi");
    expect(source).toContain("break-words");
  });

  it("uses explicit accessible expand and collapse button copy", () => {
    expect(source).toContain("Detail device");
    expect(source).toContain("Tutup");
    expect(source).toContain('type="button"');
    expect(source).toContain("groupAnnouncementDeliveries");
  });
});
