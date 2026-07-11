import { describe, it, expect } from "vitest";
import { detectInstallPlatform } from "./pwa-install";

const NOT_STANDALONE = { isStandaloneDisplay: false, iosStandalone: false };

describe("detectInstallPlatform", () => {
  describe("installed", () => {
    it("display-mode standalone wins", () => {
      expect(
        detectInstallPlatform({
          userAgent: "any",
          isStandaloneDisplay: true,
          iosStandalone: false,
        }),
      ).toBe("installed");
    });

    it("iOS standalone flag wins", () => {
      expect(
        detectInstallPlatform({
          userAgent: "any",
          isStandaloneDisplay: false,
          iosStandalone: true,
        }),
      ).toBe("installed");
    });
  });

  describe("ios", () => {
    it("iPhone Safari", () => {
      const ua =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("ios");
    });

    it("iPad Safari", () => {
      const ua =
        "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("ios");
    });

    it("iOS Chrome (CriOS) → other (no install pathway)", () => {
      const ua =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 CriOS/120.0 Mobile/15E148 Safari/604.1";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("other");
    });

    it("iOS Firefox (FxiOS) → other", () => {
      const ua =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 FxiOS/121.0 Mobile/15E148 Safari/604.1";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("other");
    });
  });

  describe("android", () => {
    it("Chrome Android", () => {
      const ua =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("android");
    });

    it("Samsung Internet", () => {
      const ua =
        "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 Chrome/115.0.0.0 SamsungBrowser/24.0 Mobile Safari/537.36";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("android");
    });

    it("Firefox Android → other (no PWA install)", () => {
      const ua =
        "Mozilla/5.0 (Android 14; Mobile; rv:122.0) Gecko/122.0 Firefox/122.0";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("other");
    });
  });

  describe("desktop", () => {
    it("Chrome desktop", () => {
      const ua =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("desktop");
    });

    it("Edge desktop", () => {
      const ua =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("desktop");
    });

    it("Firefox desktop → other", () => {
      const ua =
        "Mozilla/5.0 (X11; Linux x86_64; rv:122.0) Gecko/20100101 Firefox/122.0";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("other");
    });

    it("Safari Mac → other (no PWA install)", () => {
      const ua =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15";
      expect(
        detectInstallPlatform({ userAgent: ua, ...NOT_STANDALONE }),
      ).toBe("other");
    });
  });

  describe("defensive", () => {
    it("empty UA → other", () => {
      expect(
        detectInstallPlatform({ userAgent: "", ...NOT_STANDALONE }),
      ).toBe("other");
    });
  });
});
