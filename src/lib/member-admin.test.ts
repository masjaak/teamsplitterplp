// TDD (red → green) for Phase 3 admin helpers: CSV export, duplicate
// grouping, and row-edit normalization. All pure (no Convex/DOM) so the
// rules are pinned. The route wires these to admin Convex queries +
// the browser download; the Convex layer re-derives duplicateKey/
// searchText on write for defense-in-depth.

import { describe, it, expect } from "vitest";
import {
  escapeCsvField,
  toCsv,
  EXPORT_COLUMNS,
  buildExportFilename,
  groupDuplicateRows,
  normalizeRowEdit,
  type DuplicateRow,
} from "./member-admin";

describe("escapeCsvField", () => {
  it("quotes plain text", () => {
    expect(escapeCsvField("Budi")).toBe('"Budi"');
  });
  it("quotes + escapes fields with commas", () => {
    expect(escapeCsvField("Roamer, Jungler")).toBe('"Roamer, Jungler"');
  });
  it("doubles embedded quotes", () => {
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
  });
  it("quotes fields with newlines and carriage returns", () => {
    expect(escapeCsvField("line1\nline2")).toBe('"line1\nline2"');
    expect(escapeCsvField("a\r\nb")).toBe('"a\r\nb"');
  });
  it("renders null/undefined as empty string", () => {
    expect(escapeCsvField(null)).toBe("");
    expect(escapeCsvField(undefined)).toBe("");
  });
  it("keeps UTF-8 text intact", () => {
    expect(escapeCsvField("Yogyakarta — Café ñ 日本")).toBe('"Yogyakarta — Café ñ 日本"');
  });
  it("stringifies numbers", () => {
    expect(escapeCsvField(12345678)).toBe('"12345678"');
  });
});

describe("toCsv", () => {
  it("emits a header row then data rows (CRLF separated)", () => {
    const csv = toCsv([{ displayName: "Budi", email: "budi@mail.com" }], ["displayName", "email"]);
    expect(csv).toBe('"displayName","email"\r\n"Budi","budi@mail.com"');
  });
  it("escapes per-cell and preserves column order + missing fields", () => {
    const csv = toCsv([{ a: "x,y", b: 'q"q' }], ["a", "b", "c"]);
    expect(csv).toBe('"a","b","c"\r\n"x,y","q""q",');
  });
  it("exports only the selected columns", () => {
    const csv = toCsv([{ a: "1", secret: "nope" }], ["a"]);
    expect(csv).toBe('"a"\r\n"1"');
    expect(csv).not.toContain("nope");
  });
  it("EXPORT_COLUMNS includes admin backup fields incl email + phone", () => {
    expect(EXPORT_COLUMNS).toContain("email");
    expect(EXPORT_COLUMNS).toContain("phone");
    expect(EXPORT_COLUMNS).toContain("status");
    expect(EXPORT_COLUMNS).toContain("importId");
    expect(EXPORT_COLUMNS).toContain("duplicateKey");
  });
});

describe("buildExportFilename", () => {
  it("formats plp-member-database-{mode}-YYYY-MM-DD.csv", () => {
    expect(buildExportFilename("all", new Date("2026-06-20T10:00:00Z"))).toBe(
      "plp-member-database-all-2026-06-20.csv",
    );
    expect(buildExportFilename("duplicates", new Date("2026-01-05T00:00:00Z"))).toBe(
      "plp-member-database-duplicates-2026-01-05.csv",
    );
  });
});

describe("groupDuplicateRows", () => {
  const mk = (o: Partial<DuplicateRow>): DuplicateRow => ({
    id: Math.random().toString(36),
    status: "unclaimed",
    ...o,
  });

  it("groups rows that share an email (reason=email)", () => {
    const rows = [
      mk({ id: "a", email: "dup@mail.com" }),
      mk({ id: "b", email: "DUP@mail.com" }),
      mk({ id: "c", email: "other@mail.com" }),
    ];
    const groups = groupDuplicateRows(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0].reason).toBe("email");
    expect(groups[0].rows.map((r) => r.id).sort()).toEqual(["a", "b"]);
  });

  it("groups by mlbbId, plpUsername, phone", () => {
    expect(
      groupDuplicateRows([mk({ id: "a", mlbbId: "9" }), mk({ id: "b", mlbbId: "9" })])[0].reason,
    ).toBe("mlbbId");
    expect(
      groupDuplicateRows([mk({ id: "a", plpUsername: "x" }), mk({ id: "b", plpUsername: "x" })])[0]
        .reason,
    ).toBe("plpUsername");
    expect(
      groupDuplicateRows([mk({ id: "a", phone: "628" }), mk({ id: "b", phone: "628" })])[0].reason,
    ).toBe("phone");
  });

  it("ignores empty keys and does not group singletons", () => {
    const rows = [
      mk({ id: "a", email: "" }),
      mk({ id: "b" }),
      mk({ id: "c", email: "solo@mail.com" }),
    ];
    expect(groupDuplicateRows(rows)).toEqual([]);
  });

  it("normalizes MLBB IDs and phones before grouping", () => {
    expect(
      groupDuplicateRows([
        mk({ id: "a", mlbbId: "288 446 95" }),
        mk({ id: "b", mlbbId: "28844695" }),
      ])[0].reason,
    ).toBe("mlbbId");

    expect(
      groupDuplicateRows([
        mk({ id: "a", phone: "0812-3456" }),
        mk({ id: "b", phone: "+62 812 3456" }),
      ])[0].reason,
    ).toBe("phone");
  });

  it("ignores rows already resolved as duplicate or inactive", () => {
    const rows = [
      mk({ id: "a", email: "dup@mail.com", status: "duplicate" }),
      mk({ id: "b", email: "dup@mail.com", status: "unclaimed" }),
      mk({ id: "c", email: "dup@mail.com", status: "inactive" }),
    ];
    expect(groupDuplicateRows(rows)).toEqual([]);
  });

  it("prefers email over mlbbId so a row joins only one group", () => {
    const rows = [
      mk({ id: "a", email: "same@mail.com", mlbbId: "100" }),
      mk({ id: "b", email: "same@mail.com", mlbbId: "200" }),
      mk({ id: "c", mlbbId: "100" }),
    ];
    const groups = groupDuplicateRows(rows);
    const emailGroup = groups.find((g) => g.reason === "email");
    expect(emailGroup?.rows.map((r) => r.id).sort()).toEqual(["a", "b"]);
    // "a" was consumed by the email group, so mlbbId 100 is now a singleton (c alone) → no group.
    expect(groups.find((g) => g.reason === "mlbbId")).toBeUndefined();
  });

  it("includes claimed rows in groups but never mutates their status", () => {
    const rows = [
      mk({ id: "a", email: "dup@mail.com", status: "claimed" }),
      mk({ id: "b", email: "dup@mail.com", status: "unclaimed" }),
    ];
    const groups = groupDuplicateRows(rows);
    expect(groups[0].rows.find((r) => r.id === "a")?.status).toBe("claimed");
  });
});

describe("normalizeRowEdit", () => {
  it("trims strings and lowercases email", () => {
    const r = normalizeRowEdit({ displayName: "  Budi  ", email: "  BUDI@Mail.com " });
    expect(r.fields.displayName).toBe("Budi");
    expect(r.fields.email).toBe("budi@mail.com");
  });

  it("rebuilds duplicateKey from the edited fields", () => {
    const r = normalizeRowEdit({ email: "x@y.com" });
    expect(r.duplicateKey).toBe("email:x@y.com");
  });

  it("rebuilds normalizedSearchText (lowercased, includes fields)", () => {
    const r = normalizeRowEdit({ displayName: "Budi", city: "Semarang" });
    expect(r.normalizedSearchText).toContain("budi");
    expect(r.normalizedSearchText).toContain("semarang");
    expect(r.normalizedSearchText).toBe(r.normalizedSearchText.toLowerCase());
  });

  it("strips restricted/unknown fields (cannot edit importId, rawRow, ids)", () => {
    const r = normalizeRowEdit({
      displayName: "Budi",
      importId: "imp_1",
      rawRow: "{}",
      matchedClerkUserId: "user_x",
    } as unknown as Parameters<typeof normalizeRowEdit>[0]);
    expect((r.fields as Record<string, unknown>).importId).toBeUndefined();
    expect((r.fields as Record<string, unknown>).rawRow).toBeUndefined();
    expect((r.fields as Record<string, unknown>).matchedClerkUserId).toBeUndefined();
  });

  it("keeps a valid status when provided", () => {
    expect(normalizeRowEdit({ status: "inactive" }).fields.status).toBe("inactive");
  });
});
