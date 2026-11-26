import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { buildInboxPushPayload } from "./plp-notifications";

const serviceWorkerSource = readFileSync("public/sw.js", "utf8");

type Listener = (event: Record<string, unknown>) => void;

function createWorker(options?: { clients?: Array<Record<string, unknown>> }) {
  const listeners = new Map<string, Listener>();
  const openWindow = vi.fn(async () => undefined);
  const showNotification = vi.fn(async () => undefined);
  const worker = {
    location: { origin: "https://pakloginpak.web.id" },
    navigator: { userAgent: "Chrome", platform: "Linux" },
    skipWaiting: vi.fn(),
    addEventListener: (name: string, listener: Listener) => listeners.set(name, listener),
    registration: {
      showNotification,
      clearAppBadge: vi.fn(async () => undefined),
      setAppBadge: vi.fn(async () => undefined),
    },
    clients: {
      matchAll: vi.fn(async () => options?.clients ?? []),
      openWindow,
      claim: vi.fn(async () => undefined),
    },
  };
  vm.runInNewContext(serviceWorkerSource, {
    self: worker,
    URL,
    Response,
    fetch: vi.fn(),
    caches: { open: vi.fn(), keys: vi.fn() },
    Promise,
  });
  return { listeners, openWindow, showNotification };
}

async function dispatchClick(listener: Listener, data: Record<string, unknown>) {
  let promise: Promise<unknown> | undefined;
  listener({
    notification: { data, close: vi.fn() },
    action: "",
    waitUntil: (value: Promise<unknown>) => {
      promise = value;
    },
  });
  await promise;
}

describe("service worker Inbox deep links", () => {
  it("uses the current cache version without broad cache or registration destruction", () => {
    expect(serviceWorkerSource).toContain('const CACHE_VERSION = "v2026-11-27-asset-html-guard"');
    expect(serviceWorkerSource).not.toContain("caches.delete()");
    expect(serviceWorkerSource).not.toContain("registration.unregister");
  });

  it("waits for the update manager before activating a newly installed worker", () => {
    const installHandler = serviceWorkerSource.slice(
      serviceWorkerSource.indexOf('self.addEventListener("install"'),
      serviceWorkerSource.indexOf('self.addEventListener("activate"'),
    );
    expect(installHandler).not.toContain("skipWaiting");
  });

  it("focuses and navigates an existing PLP window to controlled detail", async () => {
    const focus = vi.fn(async () => undefined);
    const navigate = vi.fn(async () => undefined);
    const { listeners } = createWorker({
      clients: [{ url: "https://pakloginpak.web.id/home", focus, navigate }],
    });
    await dispatchClick(listeners.get("notificationclick")!, {
      notificationId: "jh76abcDEF_1234567890",
      targetUrl: "https://evil.example/steal",
    });
    expect(focus).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("https://pakloginpak.web.id/inbox/jh76abcDEF_1234567890");
  });

  it("opens the canonical Inbox route and falls back safely for an invalid id", async () => {
    const valid = createWorker();
    await dispatchClick(valid.listeners.get("notificationclick")!, {
      notificationId: "jh76abcDEF_1234567890",
    });
    expect(valid.openWindow).toHaveBeenCalledWith(
      "https://pakloginpak.web.id/inbox/jh76abcDEF_1234567890",
    );

    const invalid = createWorker();
    await dispatchClick(invalid.listeners.get("notificationclick")!, {
      notificationId: "../../admin",
      targetUrl: "https://evil.example/steal",
    });
    expect(invalid.openWindow).toHaveBeenCalledWith("https://pakloginpak.web.id/inbox");
  });

  it("displays safe payload copy with the notification id retained in data", async () => {
    const worker = createWorker();
    let promise: Promise<unknown> | undefined;
    worker.listeners.get("push")!({
      data: {
        json: () => ({
          title: "Test Notifikasi",
          body: "Pesan aman",
          data: { notificationId: "jh76abcDEF_1234567890" },
        }),
      },
      waitUntil: (value: Promise<unknown>) => {
        promise = value;
      },
    });
    await promise;
    expect(worker.showNotification).toHaveBeenCalledWith(
      "Test Notifikasi",
      expect.objectContaining({
        body: "Pesan aman",
        data: expect.objectContaining({ notificationId: "jh76abcDEF_1234567890" }),
      }),
    );
  });

  it("renders exact admin announcement content and uploaded rich image", async () => {
    const payload = buildInboxPushPayload({
      notificationId: "jh76abcDEF_1234567890",
      type: "announcement",
      title: "Turnamen Season 3 Dibuka",
      body: "Pendaftaran sudah dibuka. Slot terbatas, daftar sekarang.",
      imageUrl: "https://mellow-ermine-742.convex.cloud/api/storage/announcement-season-3",
    });
    const worker = createWorker();
    let promise: Promise<unknown> | undefined;
    worker.listeners.get("push")!({
      data: { json: () => payload },
      waitUntil: (value: Promise<unknown>) => {
        promise = value;
      },
    });
    await promise;

    expect(worker.showNotification).toHaveBeenCalledWith(
      "Turnamen Season 3 Dibuka",
      expect.objectContaining({
        body: "Pendaftaran sudah dibuka. Slot terbatas, daftar sekarang.",
        icon: "https://pakloginpak.web.id/icons/plp-icon-192-v3.png",
        image: "https://mellow-ermine-742.convex.cloud/api/storage/announcement-season-3",
      }),
    );
  });

  it("omits a large image when an announcement has no upload", async () => {
    const payload = buildInboxPushPayload({
      notificationId: "jh76abcDEF_1234567890",
      type: "announcement",
      title: "Turnamen Season 3 Dibuka",
      body: "Pendaftaran sudah dibuka. Slot terbatas, daftar sekarang.",
    });
    const worker = createWorker();
    let promise: Promise<unknown> | undefined;
    worker.listeners.get("push")!({
      data: { json: () => payload },
      waitUntil: (value: Promise<unknown>) => {
        promise = value;
      },
    });
    await promise;

    const [, options] = worker.showNotification.mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(options).not.toHaveProperty("image");
  });

  it("builds private Inbox pushes without message, invite URL, or owner identity", () => {
    const payload = buildInboxPushPayload({
      notificationId: "jh76abcDEF_1234567890",
    });
    expect(payload).toMatchObject({
      title: "Ada pesan baru di Inbox",
      body: "Buka Pak Login Pak untuk membaca pesan.",
      data: {
        notificationId: "jh76abcDEF_1234567890",
        url: "/inbox/jh76abcDEF_1234567890",
        targetUrl: "/inbox/jh76abcDEF_1234567890",
      },
    });
    expect(JSON.stringify(payload)).not.toMatch(/chat\.whatsapp\.com|clerk|private message/i);
  });
});
