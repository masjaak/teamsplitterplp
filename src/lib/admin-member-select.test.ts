import { describe, it, expect } from "vitest";
import {
  ALL_FILTER_VALUE,
  toSelectFilterValue,
  fromSelectStatusValue,
  fromSelectImportValue,
} from "./admin-member-select";

describe("admin-member-select", () => {
  it("maps empty/null filter state to the non-empty 'all' sentinel", () => {
    expect(toSelectFilterValue("")).toBe(ALL_FILTER_VALUE);
    expect(toSelectFilterValue(null)).toBe(ALL_FILTER_VALUE);
    expect(toSelectFilterValue(undefined)).toBe(ALL_FILTER_VALUE);
    expect(toSelectFilterValue("   ")).toBe(ALL_FILTER_VALUE);
  });

  it("passes a real value through unchanged", () => {
    expect(toSelectFilterValue("claimed")).toBe("claimed");
    expect(toSelectFilterValue("import_123")).toBe("import_123");
  });

  it("converts the status sentinel back to an empty filter", () => {
    expect(fromSelectStatusValue(ALL_FILTER_VALUE)).toBe("");
    expect(fromSelectStatusValue("claimed")).toBe("claimed");
  });

  it("converts the import sentinel back to null", () => {
    expect(fromSelectImportValue(ALL_FILTER_VALUE)).toBeNull();
    expect(fromSelectImportValue("import_123")).toBe("import_123");
  });
});
