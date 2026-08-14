// TDD (red → green) for the Admin "Database Member" import helpers.
//
// Everything here is PURE: no Convex, no DOM, no file I/O. The browser
// route wires these helpers to xlsx parsing + Convex mutations, but the
// import logic itself (auto-mapping, normalization, duplicate keys,
// validation, summary, search text) is unit-tested in isolation so the
// rules are pinned and regression-proof.

import { describe, it, expect } from "vitest";
import {
  autoMapColumns,
  TARGET_FIELDS,
  TARGET_FIELD_LABELS,
  normalizeMemberRow,
  duplicateKey,
  validateMemberRow,
  classifyImport,
  summarizeImport,
  buildSearchText,
  importTransition,
  sheetMatrixToTable,
  type ColumnMapping,
} from "./member-import";

describe("sheetMatrixToTable", () => {
  it("uses the first non-empty row as headers and maps the rest to objects", () => {
    const { headers, rows } = sheetMatrixToTable([
      ["Nama", "Email"],
      ["Budi", "budi@mail.com"],
      ["Sari", "sari@mail.com"],
    ]);
    expect(headers).toEqual(["Nama", "Email"]);
    expect(rows).toEqual([
      { Nama: "Budi", Email: "budi@mail.com" },
      { Nama: "Sari", Email: "sari@mail.com" },
    ]);
  });

  it("skips leading fully-empty rows before the header", () => {
    const { headers } = sheetMatrixToTable([
      ["", ""],
      ["Nama", "Email"],
      ["Budi", "x@y.com"],
    ]);
    expect(headers).toEqual(["Nama", "Email"]);
  });

  it("names blank header cells Column N and drops fully-empty data rows", () => {
    const { headers, rows } = sheetMatrixToTable([
      ["Nama", ""],
      ["Budi", "extra"],
      ["", ""],
    ]);
    expect(headers).toEqual(["Nama", "Column 2"]);
    expect(rows).toHaveLength(1);
  });

  it("returns empty headers/rows for an empty matrix", () => {
    expect(sheetMatrixToTable([])).toEqual({ headers: [], rows: [] });
  });
});

describe("autoMapColumns", () => {
  it("maps common Indonesian + English headers to target fields", () => {
    const mapping = autoMapColumns([
      "Nama Lengkap",
      "Username PLP",
      "Nick ML",
      "ID MLBB",
      "Role",
      "Rank",
      "Kota",
      "Provinsi",
      "Email",
      "No WA",
    ]);
    expect(mapping["Nama Lengkap"]).toBe("displayName");
    expect(mapping["Username PLP"]).toBe("plpUsername");
    expect(mapping["Nick ML"]).toBe("mlbbNickname");
    expect(mapping["ID MLBB"]).toBe("mlbbId");
    expect(mapping["Role"]).toBe("role");
    expect(mapping["Rank"]).toBe("rank");
    expect(mapping["Kota"]).toBe("city");
    expect(mapping["Provinsi"]).toBe("province");
    expect(mapping["Email"]).toBe("email");
    expect(mapping["No WA"]).toBe("phone");
  });

  it("disambiguates ID ML vs Nick ML by most specific keyword", () => {
    const mapping = autoMapColumns(["ID ML", "Nick ML"]);
    expect(mapping["ID ML"]).toBe("mlbbId");
    expect(mapping["Nick ML"]).toBe("mlbbNickname");
  });

  it("maps phone synonyms (WhatsApp, HP) to phone", () => {
    expect(autoMapColumns(["WhatsApp"])["WhatsApp"]).toBe("phone");
    expect(autoMapColumns(["HP"])["HP"]).toBe("phone");
  });

  it("ignores unrecognized headers", () => {
    expect(autoMapColumns(["Catatan Random"])["Catatan Random"]).toBe("ignore");
  });

  it("prevents two source columns mapping to the same target (first wins)", () => {
    const mapping = autoMapColumns(["Nama", "Nama Lengkap"]);
    const targets = Object.values(mapping).filter((t) => t === "displayName");
    expect(targets).toHaveLength(1);
  });

  it("maps the actual community Excel headers cleanly", () => {
    const mapping = autoMapColumns([
      "Nama Lengkap",
      "Nama Panggilan",
      "Domisili",
      "No. WhatsApp",
      "ID MLBB",
      "Role",
      "Hero Utama",
      "Range Umur",
      "Email",
    ]);
    expect(mapping["Nama Lengkap"]).toBe("displayName");
    expect(mapping["Nama Panggilan"]).toBe("mlbbNickname");
    expect(mapping["Domisili"]).toBe("city");
    expect(mapping["No. WhatsApp"]).toBe("phone");
    expect(mapping["ID MLBB"]).toBe("mlbbId");
    expect(mapping["Role"]).toBe("role");
    expect(mapping["Hero Utama"]).toBe("mainHero");
    expect(mapping["Range Umur"]).toBe("ageRange");
    expect(mapping["Email"]).toBe("email");
  });
});

describe("Excel-aligned mapping labels", () => {
  it("exposes the community Excel labels (not the old confusing ones)", () => {
    const labels = TARGET_FIELDS.map((f) => TARGET_FIELD_LABELS[f]);
    expect(labels).toContain("Nama Lengkap");
    expect(labels).toContain("Nama Panggilan");
    expect(labels).toContain("Domisili / Kota");
    expect(labels).toContain("No. WhatsApp");
    expect(labels).toContain("ID MLBB");
    expect(labels).toContain("Hero Utama");
    expect(labels).toContain("Range Umur");
    // The confusing primary labels are gone (phone is now No. WhatsApp).
    expect(labels).not.toContain("No. HP / WA");
    expect(labels).not.toContain("Nickname MLBB");
  });
});

describe("normalizeMemberRow", () => {
  const mapping: ColumnMapping = {
    Nama: "displayName",
    Email: "email",
    "No WA": "phone",
    "ID ML": "mlbbId",
  };

  it("trims strings and lowercases email", () => {
    const m = normalizeMemberRow(
      { Nama: "  Budi  ", Email: "  BUDI@MAIL.COM ", "No WA": "0812-3456" },
      mapping,
    );
    expect(m.displayName).toBe("Budi");
    expect(m.email).toBe("budi@mail.com");
  });

  it("normalizes phone to digits with 62 country prefix", () => {
    const m = normalizeMemberRow({ "No WA": "0812 3456 7890" }, mapping);
    expect(m.phone).toBe("62812345678 90".replace(/\s/g, ""));
  });

  it("keeps mlbbId as a string even when numeric", () => {
    const m = normalizeMemberRow({ "ID ML": 12345678 }, mapping);
    expect(m.mlbbId).toBe("12345678");
  });

  it("stores Hero Utama and Range Umur as plain string fields", () => {
    const m = normalizeMemberRow(
      { Hero: "Ling", Umur: "25-30" },
      { Hero: "mainHero", Umur: "ageRange", "ID ML": "mlbbId" },
    );
    expect(m.mainHero).toBe("Ling");
    expect(m.ageRange).toBe("25-30");
  });

  it("preserves the raw row untouched", () => {
    const raw = { Nama: "Budi", Email: "x@y.com", Extra: "keep me" };
    const m = normalizeMemberRow(raw, mapping);
    expect(m.rawRow).toEqual(raw);
  });

  it("defaults status to unclaimed for a row with a strong identifier", () => {
    const m = normalizeMemberRow({ Email: "x@y.com" }, mapping);
    expect(m.status).toBe("unclaimed");
  });
});

describe("buildSearchText", () => {
  it("concatenates searchable fields lowercased", () => {
    const text = buildSearchText({
      displayName: "Budi Santoso",
      mlbbNickname: "BedebahJr",
      mlbbId: "12345678",
      city: "Semarang",
      province: "Jawa Tengah",
      email: "budi@mail.com",
      phone: "62812345",
    });
    expect(text).toContain("budi santoso");
    expect(text).toContain("bedebahjr");
    expect(text).toContain("12345678");
    expect(text).toContain("semarang");
    expect(text).toContain("jawa tengah");
    expect(text).toBe(text.toLowerCase());
  });
});

describe("duplicateKey", () => {
  it("prefers email when available", () => {
    const k = duplicateKey({ email: "x@y.com", mlbbId: "123" });
    expect(k).toBe("email:x@y.com");
  });

  it("falls back to mlbbId, then plpUsername, then phone", () => {
    expect(duplicateKey({ mlbbId: "123" })).toBe("mlbbid:123");
    expect(duplicateKey({ plpUsername: "budi" })).toBe("plpusername:budi");
    expect(duplicateKey({ phone: "628123" })).toBe("phone:628123");
  });

  it("falls back to displayName+mlbbNickname when no strong id", () => {
    const k = duplicateKey({ displayName: "Budi", mlbbNickname: "Bdb" });
    expect(k).toBe("name:budi|bdb");
  });

  it("returns null for an empty row", () => {
    expect(duplicateKey({})).toBeNull();
  });

  it("produces the same key for the same email regardless of case/space", () => {
    const a = duplicateKey({ email: "X@Y.com" });
    const b = duplicateKey({ email: " x@y.com " });
    expect(a).toBe(b);
  });
});

describe("validateMemberRow", () => {
  it("is invalid when no useful field is present", () => {
    expect(validateMemberRow({ role: "Mid", rank: "Mythic" }).valid).toBe(false);
  });

  it("is valid with only a nickname", () => {
    expect(validateMemberRow({ mlbbNickname: "Bedebah" }).valid).toBe(true);
  });

  it("is valid with an email", () => {
    expect(validateMemberRow({ email: "x@y.com" }).valid).toBe(true);
  });
});

describe("classifyImport", () => {
  const mapping: ColumnMapping = {
    Nama: "displayName",
    Nick: "mlbbNickname",
    Email: "email",
    "ID ML": "mlbbId",
    Role: "role",
  };

  it("marks the second row with a duplicate email as duplicate", () => {
    const rows = classifyImport(
      [
        { Nama: "Budi", Email: "dup@mail.com" },
        { Nama: "Budi2", Email: "DUP@mail.com" },
      ],
      mapping,
    );
    expect(rows[0].member.status).toBe("unclaimed");
    expect(rows[1].member.status).toBe("duplicate");
    expect(rows[0].member.duplicateKey).toBe(rows[1].member.duplicateKey);
  });

  it("marks the second row with a duplicate mlbbId as duplicate", () => {
    const rows = classifyImport(
      [
        { Nama: "A", "ID ML": "999" },
        { Nama: "B", "ID ML": "999" },
      ],
      mapping,
    );
    expect(rows[1].member.status).toBe("duplicate");
  });

  it("marks an empty-of-identity row invalid (not imported)", () => {
    const rows = classifyImport([{ Role: "Mid" }], mapping);
    expect(rows[0].valid).toBe(false);
  });

  it("marks a name/nickname-only row as needs_review (valid but ambiguous)", () => {
    const rows = classifyImport([{ Nama: "OnlyName" }], mapping);
    expect(rows[0].valid).toBe(true);
    expect(rows[0].member.status).toBe("needs_review");
  });

  it("assigns sequential 1-based row numbers", () => {
    const rows = classifyImport([{ Email: "a@b.com" }, { Email: "c@d.com" }], mapping);
    expect(rows[0].rowNumber).toBe(1);
    expect(rows[1].rowNumber).toBe(2);
  });
});

describe("summarizeImport", () => {
  const mapping: ColumnMapping = {
    Nama: "displayName",
    Email: "email",
  };

  it("partitions rows into imported / duplicates / needsReview / invalid", () => {
    const rows = classifyImport(
      [
        { Email: "a@b.com" }, // unclaimed -> imported
        { Email: "a@b.com" }, // duplicate
        { Nama: "OnlyName" }, // needs_review
        { Nama: "" }, // invalid
      ],
      mapping,
    );
    const summary = summarizeImport(rows);
    expect(summary.total).toBe(4);
    expect(summary.imported).toBe(1);
    expect(summary.duplicates).toBe(1);
    expect(summary.needsReview).toBe(1);
    expect(summary.invalid).toBe(1);
    expect(summary.imported + summary.duplicates + summary.needsReview + summary.invalid).toBe(
      summary.total,
    );
  });
});

describe("importTransition (state machine)", () => {
  it("follows the happy path idle -> imported", () => {
    let s = importTransition("idle", { type: "select_file" });
    expect(s).toEqual({ ok: true, state: "file_selected" });
    s = importTransition(s.state, { type: "parse_success" });
    expect(s.state).toBe("parsed");
    s = importTransition(s.state, { type: "update_mapping" });
    expect(s.state).toBe("mapping");
    s = importTransition(s.state, { type: "preview_rows" });
    expect(s.state).toBe("preview");
    s = importTransition(s.state, { type: "confirm_import" });
    expect(s.state).toBe("importing");
    s = importTransition(s.state, { type: "import_success" });
    expect(s.state).toBe("imported");
  });

  it("routes parse_failed and import_failed to error", () => {
    expect(importTransition("file_selected", { type: "parse_failed" }).state).toBe("error");
    expect(importTransition("importing", { type: "import_failed" }).state).toBe("error");
  });

  it("rejects invalid transitions and keeps the current state", () => {
    const r = importTransition("idle", { type: "confirm_import" });
    expect(r.ok).toBe(false);
    expect(r.state).toBe("idle");
  });

  it("rejects importing before preview (cannot skip mapping/preview)", () => {
    expect(importTransition("parsed", { type: "confirm_import" }).ok).toBe(false);
  });

  it("always allows reset back to idle", () => {
    expect(importTransition("error", { type: "reset" })).toEqual({ ok: true, state: "idle" });
    expect(importTransition("imported", { type: "reset" })).toEqual({ ok: true, state: "idle" });
    expect(importTransition("preview", { type: "reset" })).toEqual({ ok: true, state: "idle" });
  });
});
