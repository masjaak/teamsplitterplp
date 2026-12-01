import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  urlBase64ToUint8Array,
  arrayBufferToBase64Url,
  detectDeviceLabel,
  detectPushEnvironment,
  pushApplicationServerKeyMatches,
  resetPushSyncCoordinatorForTests,
  runManagedPushSubscriptionSync,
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

describe("runManagedPushSubscriptionSync", () => {
  const vapidPublicKey =
    "BIepeHQSqDSvyRPSo1sTl5E3rc3dFbH5OGAWT9pIxYRiaE1kmQCshftUlAs9XSBlRLtlv2hP7K2YJPHkw87B1Oo";
  let permission: NotificationPermission = "granted";
  let subscribeCalls = 0;
  let requestPermission = vi.fn();

  function installBrowserMocks(subscriptionDelayMs = 0) {
    subscribeCalls = 0;
    requestPermission = vi.fn(async () => {
      permission = "granted";
      return permission;
    });
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        PushManager: function PushManager() {},
        Notification: {},
      },
    });
    Object.defineProperty(globalThis, "Notification", {
      configurable: true,
      value: {
        get permission() {
          return permission;
        },
        requestPermission,
      },
    });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        userAgent:
          "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
        serviceWorker: {
          ready: Promise.resolve({
            pushManager: {
              getSubscription: vi.fn(async () => null),
              subscribe: vi.fn(async () => {
                subscribeCalls += 1;
                if (subscriptionDelayMs > 0) {
                  await new Promise((resolve) => setTimeout(resolve, subscriptionDelayMs));
                }
                return {
                  endpoint: "https://push.example/subscription",
                  getKey: () => new Uint8Array([1, 2, 3]).buffer,
                  options: {
                    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey).buffer,
                  },
                };
              }),
            },
          }),
        },
      },
    });
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { hostname: "pakloginpak.web.id" },
    });
  }

  beforeEach(() => {
    resetPushSyncCoordinatorForTests();
    permission = "granted";
    vi.useRealTimers();
    installBrowserMocks();
  });

  afterEach(() => {
    resetPushSyncCoordinatorForTests();
    vi.restoreAllMocks();
  });

  it("dedupes concurrent auto sync calls with a single in-flight operation", async () => {
    installBrowserMocks(20);
    const saveSubscription = vi.fn(async () => {});

    const first = runManagedPushSubscriptionSync({
      vapidPublicKey,
      trigger: "auto",
      timeoutMs: 1000,
      saveSubscription,
      now: () => 100_000,
    });
    const second = runManagedPushSubscriptionSync({
      vapidPublicKey,
      trigger: "auto",
      timeoutMs: 1000,
      saveSubscription,
      now: () => 100_001,
    });

    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult.state).toBe("active");
    expect(secondResult.state).toBe("active");
    expect(secondResult.skipped).toBe("in_flight");
    expect(subscribeCalls).toBe(1);
    expect(saveSubscription).toHaveBeenCalledTimes(1);
  });

  it("skips auto sync inside cooldown", async () => {
    const saveSubscription = vi.fn(async () => {});

    await runManagedPushSubscriptionSync({
      vapidPublicKey,
      trigger: "auto",
      timeoutMs: 1000,
      saveSubscription,
      now: () => 200_000,
    });
    const result = await runManagedPushSubscriptionSync({
      vapidPublicKey,
      trigger: "auto",
      timeoutMs: 1000,
      saveSubscription,
      now: () => 205_000,
    });

    expect(result.skipped).toBe("cooldown");
    expect(subscribeCalls).toBe(1);
    expect(saveSubscription).toHaveBeenCalledTimes(1);
  });

  it("suppresses repeat successful auto saves for five minutes but permits manual sync", async () => {
    const saveSubscription = vi.fn(async () => {});
    const input = {
      vapidPublicKey,
      coordinatorKey: "user-1:vapid-current",
      timeoutMs: 1000,
      saveSubscription,
      trigger: "auto" as const,
    };
    await runManagedPushSubscriptionSync({ ...input, now: () => 100_000 });
    const skipped = await runManagedPushSubscriptionSync({ ...input, now: () => 145_000 });
    expect(skipped.skipped).toBe("cooldown");
    expect(saveSubscription).toHaveBeenCalledTimes(1);
    await runManagedPushSubscriptionSync({ ...input, trigger: "manual", now: () => 146_000 });
    expect(saveSubscription).toHaveBeenCalledTimes(2);
    await runManagedPushSubscriptionSync({ ...input, now: () => 400_001 });
    expect(saveSubscription).toHaveBeenCalledTimes(3);
  });

  it("keeps the short retry window after a failed auto save", async () => {
    const saveSubscription = vi.fn(async () => {});
    saveSubscription.mockRejectedValueOnce(new Error("temporary failure"));
    const input = {
      vapidPublicKey,
      coordinatorKey: "user-1:vapid-current",
      timeoutMs: 1000,
      saveSubscription,
      trigger: "auto" as const,
    };
    const failed = await runManagedPushSubscriptionSync({ ...input, now: () => 100_000 });
    expect(failed.state).toBe("syncFailed");
    const recovered = await runManagedPushSubscriptionSync({ ...input, now: () => 130_001 });
    expect(recovered.state).toBe("active");
    expect(saveSubscription).toHaveBeenCalledTimes(2);
  });

  it("does not apply one user's cooldown to a different signed-in user", async () => {
    const saveSubscription = vi.fn(async () => {});

    await runManagedPushSubscriptionSync({
      vapidPublicKey,
      coordinatorKey: "user-1:vapid-current",
      trigger: "auto",
      timeoutMs: 1000,
      saveSubscription,
      now: () => 210_000,
    });
    await runManagedPushSubscriptionSync({
      vapidPublicKey,
      coordinatorKey: "user-2:vapid-current",
      trigger: "auto",
      timeoutMs: 1000,
      saveSubscription,
      now: () => 210_001,
    });

    expect(subscribeCalls).toBe(2);
    expect(saveSubscription).toHaveBeenCalledTimes(2);
  });

  it("returns the old endpoint when replacing a mismatched VAPID subscription", async () => {
    const unsubscribe = vi.fn(async () => true);
    const subscribe = vi.fn(async () => ({
      endpoint: "https://push.example/current",
      getKey: () => new Uint8Array([1, 2, 3]).buffer,
      options: {
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey).buffer,
      },
      expirationTime: null,
    }));
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        userAgent: "Chrome",
        serviceWorker: {
          ready: Promise.resolve({
            pushManager: {
              getSubscription: vi.fn(async () => ({
                endpoint: "https://push.example/old",
                getKey: () => new Uint8Array([1, 2, 3]).buffer,
                options: { applicationServerKey: new Uint8Array([9, 9, 9]).buffer },
                unsubscribe,
              })),
              subscribe,
            },
          }),
        },
      },
    });

    const result = await runManagedPushSubscriptionSync({
      vapidPublicKey,
      coordinatorKey: "user-1:vapid-current",
      trigger: "manual",
      timeoutMs: 1000,
    });

    expect(result.state).toBe("active");
    expect(result.subscription?.replacedEndpoint).toBe("https://push.example/old");
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(subscribe).toHaveBeenCalledOnce();
  });

  it("dedupes manual sync during an in-flight sync", async () => {
    installBrowserMocks(20);
    const saveSubscription = vi.fn(async () => {});

    const first = runManagedPushSubscriptionSync({
      vapidPublicKey,
      trigger: "auto",
      timeoutMs: 1000,
      saveSubscription,
      now: () => 300_000,
    });
    const second = runManagedPushSubscriptionSync({
      vapidPublicKey,
      trigger: "manual",
      requestPermission: true,
      timeoutMs: 1000,
      saveSubscription,
      now: () => 300_001,
    });

    const [, secondResult] = await Promise.all([first, second]);
    expect(secondResult.skipped).toBe("in_flight");
    expect(subscribeCalls).toBe(1);
  });

  it("does not request permission for auto sync when permission is default", async () => {
    permission = "default";
    const result = await runManagedPushSubscriptionSync({
      vapidPublicKey,
      trigger: "auto",
      timeoutMs: 1000,
      now: () => 400_000,
    });

    expect(result.state).toBe("needsPermission");
    expect(requestPermission).not.toHaveBeenCalled();
    expect(subscribeCalls).toBe(0);
  });

  it("returns blocked when permission is denied", async () => {
    permission = "denied";
    const result = await runManagedPushSubscriptionSync({
      vapidPublicKey,
      trigger: "auto",
      timeoutMs: 1000,
      now: () => 500_000,
    });

    expect(result.state).toBe("blocked");
    expect(requestPermission).not.toHaveBeenCalled();
    expect(subscribeCalls).toBe(0);
  });

  it("returns failed on timeout instead of staying in sync", async () => {
    installBrowserMocks(50);
    const result = await runManagedPushSubscriptionSync({
      vapidPublicKey,
      trigger: "manual",
      requestPermission: true,
      timeoutMs: 1,
      now: () => 600_000,
    });

    expect(result.state).toBe("syncFailed");
    expect(result.message).toContain("Notifikasi belum sync");
  });
});
