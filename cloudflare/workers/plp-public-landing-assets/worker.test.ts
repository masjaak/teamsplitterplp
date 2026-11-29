import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { PUBLISHED_AFTER } from "./worker.mjs";
import { LANDING_PUBLISHED_AFTER } from "../../../src/features/landing/landingPublicApi";

it("shares its publication cutoff with the landing champion sync", () => {
  expect(PUBLISHED_AFTER).toBe(LANDING_PUBLISHED_AFTER);
});

const FIXED_HERO = "convex/kg221rs521fp755jn0eyfe2y4d8abejh";
const NEW_ID = "kg2newheroimage000000000000000000";

function bucket(entries: Record<string, string>) {
  return {
    async get(key: string) {
      const body = entries[key];
      return body === undefined
        ? null
        : {
            body,
            size: body.length,
            httpEtag: `"${key}"`,
            httpMetadata: { contentType: "image/png" },
          };
    },
  };
}

function runtime(assets: unknown[], slides: unknown[] = []) {
  return vi.fn(async (_url: string, init: RequestInit) => {
    const { path } = JSON.parse(String(init.body));
    const value = path === "landingAssets:listPublic" ? assets : slides;
    return new Response(JSON.stringify({ status: "success", value }));
  });
}

const env = (entries: Record<string, string>) => ({
  PUBLIC_LANDING_R2: bucket(entries),
  RUNTIME_URL: "https://runtime.test/functions/v1/plp-runtime",
  RUNTIME_PUBLISHABLE_KEY: "sb_publishable_test",
});

const get = (name: string, e: ReturnType<typeof env>) =>
  worker.fetch(new Request(`https://media.test/${name}`), e);

afterEach(() => vi.unstubAllGlobals());

describe("public landing assets worker", () => {
  it("serves the published admin image once it is replaced after the release cutoff", async () => {
    vi.stubGlobal(
      "fetch",
      runtime([
        {
          slotKey: "hero_visual",
          active: true,
          imageUrl: `https://media.test/${NEW_ID}?sig=abc`,
          updatedAt: PUBLISHED_AFTER + 1,
          imageUploadedAt: PUBLISHED_AFTER + 1,
        },
      ]),
    );
    const response = await get(
      "hero_visual.webp",
      env({ [`convex/${NEW_ID}`]: "new", [FIXED_HERO]: "old" }),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("new");
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Cache-Control")).toContain("max-age=300");
  });

  it("keeps the verified artwork when the record predates the cutoff, is inactive, or has no image", async () => {
    for (const asset of [
      {
        slotKey: "hero_visual",
        active: true,
        imageUrl: `https://media.test/${NEW_ID}`,
        updatedAt: PUBLISHED_AFTER - 1,
        imageUploadedAt: PUBLISHED_AFTER - 1,
      },
      // Toggled off/on (or text edited) after the cutoff: updatedAt is new, the file is not.
      {
        slotKey: "hero_visual",
        active: true,
        imageUrl: `https://media.test/${NEW_ID}`,
        updatedAt: PUBLISHED_AFTER + 1,
        imageUploadedAt: PUBLISHED_AFTER - 1,
      },
      // Pre-deploy runtime (no imageUploadedAt) never publishes.
      {
        slotKey: "hero_visual",
        active: true,
        imageUrl: `https://media.test/${NEW_ID}`,
        updatedAt: PUBLISHED_AFTER + 1,
      },
      {
        slotKey: "hero_visual",
        active: false,
        imageUrl: `https://media.test/${NEW_ID}`,
        updatedAt: PUBLISHED_AFTER + 1,
        imageUploadedAt: PUBLISHED_AFTER + 1,
      },
      {
        slotKey: "hero_visual",
        active: true,
        imageUrl: null,
        updatedAt: PUBLISHED_AFTER + 1,
        imageUploadedAt: PUBLISHED_AFTER + 1,
      },
    ]) {
      vi.stubGlobal("fetch", runtime([asset]));
      const response = await get(
        "hero_visual.webp",
        env({ [`convex/${NEW_ID}`]: "new", [FIXED_HERO]: "old" }),
      );
      expect(await response.text()).toBe("old");
    }
  });

  it("falls back to the verified artwork when the runtime or the new object is unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 503 })),
    );
    expect(await (await get("hero_visual.webp", env({ [FIXED_HERO]: "old" }))).text()).toBe("old");
    vi.stubGlobal(
      "fetch",
      runtime([
        {
          slotKey: "hero_visual",
          active: true,
          imageUrl: `https://media.test/${NEW_ID}`,
          updatedAt: PUBLISHED_AFTER + 1,
          imageUploadedAt: PUBLISHED_AFTER + 1,
        },
      ]),
    );
    const fallback = await get("hero_visual.webp", env({ [FIXED_HERO]: "old" }));
    expect(await fallback.text()).toBe("old");
    expect(fallback.headers.get("Content-Type")).toBe("image/webp");
  });

  it("resolves upcoming-event slots from published slides", async () => {
    vi.stubGlobal(
      "fetch",
      runtime(
        [],
        [
          {
            slideKey: "upcoming_event_charity_match",
            desktopImageUrl: `https://media.test/${NEW_ID}`,
            updatedAt: PUBLISHED_AFTER + 5,
          },
        ],
      ),
    );
    const response = await get(
      "upcoming_event_charity_match.webp",
      env({ [`convex/${NEW_ID}`]: "slide" }),
    );
    expect(await response.text()).toBe("slide");
  });

  it("still rejects unknown names, query strings and writes", async () => {
    vi.stubGlobal("fetch", runtime([]));
    const e = env({});
    expect((await get("secret.webp", e)).status).toBe(404);
    expect(
      (await worker.fetch(new Request("https://media.test/hero_visual.webp?x=1"), e)).status,
    ).toBe(404);
    expect(
      (
        await worker.fetch(
          new Request("https://media.test/hero_visual.webp", { method: "POST" }),
          e,
        )
      ).status,
    ).toBe(405);
  });

  it("never follows a published URL to a non-storage path", async () => {
    vi.stubGlobal(
      "fetch",
      runtime([
        {
          slotKey: "hero_visual",
          active: true,
          imageUrl: "https://media.test/../private/x",
          updatedAt: PUBLISHED_AFTER + 1,
          imageUploadedAt: PUBLISHED_AFTER + 1,
        },
      ]),
    );
    expect(await (await get("hero_visual.webp", env({ [FIXED_HERO]: "old" }))).text()).toBe("old");
  });
});
