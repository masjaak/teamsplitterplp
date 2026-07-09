import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./AdminDashboardWidgets.tsx", import.meta.url), "utf8");

describe("AdminDashboardWidgets labels", () => {
  it("labels testimonial pending queue as landing review pending", () => {
    expect(source).toContain('label="Landing Review Pending"');
    expect(source).toContain("Review testimonial yang menunggu approval landing.");
    expect(source).not.toContain('label="Pending Approval"');
  });
});
