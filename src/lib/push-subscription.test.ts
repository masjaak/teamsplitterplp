import { describe, it, expect } from "vitest";
import {
  urlBase64ToUint8Array,
  arrayBufferToBase64Url,
  detectDeviceLabel,
  detectPushEnvironment,
  pushApplicationServerKeyMatches,
  subscriptionUsesVapidKey,
} from "./push-subscription";

describe("urlBase64ToUint8Array", () => {
  it("decodes a typical VAPID public key", () => {
    // 65 raw bytes (1 prefix + 64 EC point) → 88 url-safe base64 chars.
    const sample =
      "BIepeHQSqDSvyRPSo1sTl5E3rc3dFbH5OGAWT9pIxYRiaE1kmQCshftUlAs9XSBlRLtlv2hP7K2YJPHkw87B1Oo";
    const out = urlBase64ToUint8Array(sample);
    expect(out).toBeInstanceOf(Uint8Array);
    expect(out.length).toBe(65);
    // VAPID public key always starts with 0x04 (uncompressed point prefix).
    expect(out[0]).toBe(0x04);
  });

  it("handles inputs requiring padding", () => {
    // 'YQ' (length 2) → needs 2 '=' pad → decodes to 'a'.
    const out = urlBase64ToUint8Array("YQ");
    expect(out.length).toBe(1);
    expect(out[0]).toBe(0x61); // ASCII 'a'
  });

  it("converts URL-safe characters back to standard base64", () => {
    // Crafted: bytes [0xfb, 0xff] standard base64 = "+/8" → URL-safe = "-_8"
    const out = urlBase64ToUint8Array("-_8");
    expect(out.length).toBe(2);
    expect(out[0]).toBe(0xfb);
    expect(out[1]).toBe(0xff);
  });

  it("returns empty array for empty input", () => {
    expect(urlBase64ToUint8Array("").length).toBe(0);
  });
});

describe("arrayBufferToBase64Url", () => {
  it("encodes empty buffer to empty string", () => {
    expect(arrayBufferToBase64Url(null)).toBe("");
  });

  it("round-trips with urlBase64ToUint8Array", () => {
    const sample =
      "BIepeHQSqDSvyRPSo1sTl5E3rc3dFbH5OGAWT9pIxYRiaE1kmQCshftUlAs9XSBlRLtlv2hP7K2YJPHkw87B1Oo";
    const bytes = urlBase64ToUint8Array(sample);
    const buf = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    expect(arrayBufferToBase64Url(buf)).toBe(sample);
  });

  it("uses URL-safe alphabet (no padding)", () => {
    // Bytes [0xfb, 0xff] → standard "+/8=" → URL-safe "-_8" (no padding).
    const buf = new Uint8Array([0xfb, 0xff]).buffer;
    const out = arrayBufferToBase64Url(buf);
    expect(out).toBe("-_8");
    expect(out).not.toContain("=");
    expect(out).not.toContain("+");
    expect(out).not.toContain("/");
  });
});

describe("detectDeviceLabel", () => {
  const cases: Array<{ ua: string; expected: string }> = [
    {
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      expected: "iOS Safari",
    },
    {
      ua: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
      expected: "Android Chrome",
    },
    {
      ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      expected: "Mac Chrome",
    },
    {
      ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
      expected: "Windows Edge",
    },
    {
      ua: "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0",
      expected: "Linux Firefox",
    },
    { ua: "", expected: "Unknown" },
  ];
  for (const c of cases) {
    it(`maps UA: ${c.ua.slice(0, 40)}... → "${c.expected}"`, () => {
      expect(detectDeviceLabel(c.ua)).toBe(c.expected);
    });
  }
});

describe("pushApplicationServerKeyMatches", () => {
  const sample =
    "BIepeHQSqDSvyRPSo1sTl5E3rc3dFbH5OGAWT9pIxYRiaE1kmQCshftUlAs9XSBlRLtlv2hP7K2YJPHkw87B1Oo";

  it("detects a subscription created with the current VAPID public key", () => {
    const key = urlBase64ToUint8Array(sample);
    const subscription = {
      options: {
        applicationServerKey: key.buffer.slice(
          key.byteOffset,
          key.byteOffset + key.byteLength,
        ) as ArrayBuffer,
      },
    } as PushSubscription;

    expect(pushApplicationServerKeyMatches(subscription, sample)).toBe(true);
  });

  it("accepts typed-array applicationServerKey views", () => {
    const key = urlBase64ToUint8Array(sample);
    const padded = new Uint8Array(key.byteLength + 4);
    padded.set([9, 9], 0);
    padded.set(key, 2);
    const subscription = {
      options: {
        applicationServerKey: padded.subarray(2, 2 + key.byteLength),
      },
    } as unknown as PushSubscription;

    expect(subscriptionUsesVapidKey(subscription, sample)).toBe(true);
  });

  it("rejects subscriptions created with a different VAPID public key", () => {
    const subscription = {
      options: {
        applicationServerKey: new Uint8Array([1, 2, 3]).buffer,
      },
    } as PushSubscription;

    expect(pushApplicationServerKeyMatches(subscription, sample)).toBe(false);
  });
});

describe("detectPushEnvironment", () => {
  it("detects production, staging, and development hosts", () => {
    expect(detectPushEnvironment("pakloginpak.web.id")).toBe("production");
    expect(detectPushEnvironment("staging-teamsplitterplp.vercel.app")).toBe("staging");
    expect(detectPushEnvironment("localhost")).toBe("development");
  });
});
