import { describe, expect, it } from "vitest";
import {
  detectSuspiciousUserText,
  getInitialsSafe,
  normalizePlainText,
  safeCsvCell,
  validateUsername,
} from "./securityText";

describe("security text utilities", () => {
  it.each([
    "<script>alert(1)</script>",
    'asdf"><script src=//4l.si>',
    "<img src=x onerror=alert(1)>",
    "javascript:alert(1)",
    "<svg onload=alert(1)>",
    "&lt;script&gt;alert(1)&lt;/script&gt;",
    "%3Cscript%3Ealert(1)%3C/script%3E",
    "\\u003cscript>alert(1)",
  ])("flags suspicious payload: %s", (payload) => {
    expect(detectSuspiciousUserText(payload).suspicious).toBe(true);
  });

  it("allows normal PLP review text", () => {
    expect(detectSuspiciousUserText("normal review dari member PLP").suspicious).toBe(false);
  });

  it("normalizes plain text without creating HTML", () => {
    expect(normalizePlainText("  Pak\u0000   Login\n\n\nPak  ", 40)).toBe("Pak Login\n\nPak");
  });

  it("validates strict usernames", () => {
    expect(validateUsername("pak.login-123").ok).toBe(true);
    expect(validateUsername("pa").ok).toBe(true);
    expect(validateUsername("pak login").ok).toBe(false);
    expect(validateUsername("<script>").ok).toBe(false);
    expect(validateUsername("pak/login").ok).toBe(false);
    expect(validateUsername("p").ok).toBe(false);
  });

  it.each(["=cmd", "+cmd", "-cmd", "@cmd", "\tcmd", "\rcmd"])(
    "prefixes CSV formula-like values: %s",
    (value) => {
      expect(safeCsvCell(value)).toBe(`"'${value.replace(/"/g, '""')}"`);
    },
  );

  it("quotes and escapes CSV cells", () => {
    expect(safeCsvCell('Pak "Login", Pak')).toBe('"Pak ""Login"", Pak"');
  });

  it("builds safe initials", () => {
    expect(getInitialsSafe("Pak Login")).toBe("PL");
    expect(getInitialsSafe("")).toBe("PL");
  });
});
