import { describe, expect, it } from "vitest";
import {
  assertArtifactContract,
  assertDeploymentIdentity,
  assertFeatureDependencyContract,
  assertPublicSourceContract,
  assertReleaseScope,
  assertSingleRootRoute,
} from "./release-guard-lib.mjs";

const contract = {
  canonicalWorktree: "/canonical/plp",
  canonicalBranch: "production/plp-canonical",
  remote: "https://github.com/masjaak/teamsplitterplp.git",
  vercel: { orgId: "team", projectId: "project" },
  public: {
    artifactMarkers: [
      "data-landing-v3-structure",
      "plp-public",
      "Selesai urusan.",
      "plp-photo-selectors--empty",
      "BESOK SIBUK LAGI.",
    ],
    forbiddenLegacyTokens: [
      "landing-shell",
      "SISTEM KOMUNITAS YANG TERASA RAPI.",
      "Cerita A (pratinjau)",
      "file:///vercel/path0",
    ],
  },
};

describe("PLP release guard", () => {
  const beforeConfig = {
    rewrites: [{ source: "/", destination: "/index.html" }],
    headers: [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'",
          },
        ],
      },
    ],
  };
  const afterConfig = {
    ...beforeConfig,
    headers: [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; object-src 'none'",
          },
        ],
      },
    ],
  };

  it("admits only the verified analytics CSP additions for the authorized infrastructure fix", () => {
    expect(() =>
      assertReleaseScope("ADMIN_FEATURE_FIX", ["vercel.json"], { beforeConfig, afterConfig }),
    ).not.toThrow();
    expect(() =>
      assertReleaseScope("HERMES_ONLY", ["vercel.json"], { beforeConfig, afterConfig }),
    ).toThrow();
    expect(() =>
      assertReleaseScope("ADMIN_FEATURE_FIX", ["vercel.json", "src/styles.css"], {
        beforeConfig,
        afterConfig,
      }),
    ).toThrow();
  });

  it.each(["rewrite", "arbitrary-origin", "weaken-policy", "unverified"])(
    "rejects CSP exception misuse: %s",
    (change) => {
      const altered = structuredClone(afterConfig);
      if (change === "rewrite") altered.rewrites[0].destination = "/different.html";
      if (change === "arbitrary-origin")
        altered.headers[0].headers[0].value += "; frame-src https://untrusted.example";
      if (change === "weaken-policy")
        altered.headers[0].headers[0].value = altered.headers[0].headers[0].value.replace(
          "object-src 'none'",
          "object-src *",
        );
      expect(() =>
        assertReleaseScope(
          "ADMIN_FEATURE_FIX",
          ["vercel.json"],
          change === "unverified" ? undefined : { beforeConfig, afterConfig: altered },
        ),
      ).toThrow();
    },
  );

  it("admits server-only vercel.json keys (regions, functions, schedules) for non-visual fixes", () => {
    const serverOnly = {
      ...beforeConfig,
      regions: ["sin1"],
      functions: { "api/x.ts": { maxDuration: 30 } },
      schedules: { tick: { schedule: "*/15 * * * *", function: "api/x" } },
    };
    expect(() =>
      assertReleaseScope("ADMIN_FEATURE_FIX", ["vercel.json"], {
        beforeConfig,
        afterConfig: serverOnly,
      }),
    ).not.toThrow();
    expect(() =>
      assertReleaseScope("HERMES_ONLY", ["vercel.json"], { beforeConfig, afterConfig: serverOnly }),
    ).toThrow();
  });

  it.each(["rewrites", "headers", "redirects", "outputDirectory"])(
    "still blocks public vercel.json key %s next to server-only keys",
    (key) => {
      const altered = { ...structuredClone(beforeConfig), regions: ["sin1"], [key]: "changed" };
      expect(() =>
        assertReleaseScope("ADMIN_FEATURE_FIX", ["vercel.json"], {
          beforeConfig,
          afterConfig: altered,
        }),
      ).toThrow();
    },
  );

  it("permits only the verified Hub feed rewrite before the existing public routes", () => {
    const afterConfig = {
      ...structuredClone(beforeConfig),
      rewrites: [
        { source: "/api/hub/members", destination: "/api/plp-hub-members.ts" },
        ...beforeConfig.rewrites,
      ],
    };
    expect(() =>
      assertReleaseScope("ADMIN_FEATURE_FIX", ["vercel.json"], { beforeConfig, afterConfig }),
    ).not.toThrow();
    const altered = structuredClone(afterConfig);
    altered.rewrites[1].destination = "/different.html";
    expect(() =>
      assertReleaseScope("ADMIN_FEATURE_FIX", ["vercel.json"], {
        beforeConfig,
        afterConfig: altered,
      }),
    ).toThrow();
    expect(() =>
      assertReleaseScope("HERMES_ONLY", ["vercel.json"], { beforeConfig, afterConfig }),
    ).toThrow();
  });

  it("permits the Hub profile and link rewrites on top of the live feed rewrite", () => {
    const feed = { source: "/api/hub/members", destination: "/api/plp-hub-members.ts" };
    const live = { ...structuredClone(beforeConfig), rewrites: [feed, ...beforeConfig.rewrites] };
    const afterConfig = {
      ...structuredClone(live),
      rewrites: [
        feed,
        { source: "/api/hub/profile", destination: "/api/plp-hub-profile.ts" },
        { source: "/api/hub/link", destination: "/api/plp-hub-link.ts" },
        ...beforeConfig.rewrites,
      ],
    };
    expect(() =>
      assertReleaseScope("ADMIN_FEATURE_FIX", ["vercel.json"], { beforeConfig: live, afterConfig }),
    ).not.toThrow();
    const sneaky = structuredClone(afterConfig);
    sneaky.rewrites[1].destination = "/index.html";
    expect(() =>
      assertReleaseScope("ADMIN_FEATURE_FIX", ["vercel.json"], {
        beforeConfig: live,
        afterConfig: sneaky,
      }),
    ).toThrow();
  });

  it("A: permits exactly one generated root route", () => {
    expect(() =>
      assertSingleRootRoute({
        routeTreeSource: 'import { Route as IndexRouteImport } from "./routes/index"',
        routeFiles: ["src/routes/index.tsx"],
        legacyPaths: [],
      }),
    ).not.toThrow();
  });

  it("B: rejects a legacy homepage path", () => {
    expect(() =>
      assertSingleRootRoute({
        routeTreeSource: 'import { Route as IndexRouteImport } from "./routes/index"',
        routeFiles: ["src/routes/index.tsx"],
        legacyPaths: ["src/routes/index 2.tsx"],
      }),
    ).toThrow("legacy root route");
  });

  it("C: blocks public changes in HERMES_ONLY scope", () => {
    expect(() => assertReleaseScope("HERMES_ONLY", ["src/routes/admin_.hermes.tsx"])).not.toThrow();
    expect(() => assertReleaseScope("HERMES_ONLY", ["src/styles.css"])).toThrow(
      "Hermes-only release modifies public homepage surface",
    );
  });

  it("allows a non-visual admin feature fix while preserving the public boundary", () => {
    expect(() =>
      assertReleaseScope("ADMIN_FEATURE_FIX", ["src/routes/admin_.community.tsx"]),
    ).not.toThrow();
    expect(() => assertReleaseScope("ADMIN_FEATURE_FIX", ["src/styles.css"])).toThrow(
      "non-public-UI release modifies public homepage surface",
    );
  });

  it("D: accepts an unchanged canonical artifact after a Hermes-only change", () => {
    expect(() => assertReleaseScope("HERMES_ONLY", ["convex/hermesOps.ts"])).not.toThrow();
    expect(() =>
      assertArtifactContract({
        indexHtml:
          '<main data-landing-v3-structure="true">Selesai urusan. plp-photo-selectors--empty BESOK SIBUK LAGI.</main>',
        artifactText:
          "data-landing-v3-structure plp-public Selesai urusan. plp-photo-selectors--empty BESOK SIBUK LAGI.",
        contract,
      }),
    ).not.toThrow();
  });

  it("E: fails closed from a noncanonical worktree", () => {
    expect(() =>
      assertDeploymentIdentity({
        cwd: "/tmp/stale-release",
        contract,
        remote: contract.remote,
        branch: contract.canonicalBranch,
        project: { orgId: "team", projectId: "project" },
      }),
    ).toThrow("production release must run from");
  });

  it("F: fails closed for the wrong Vercel project", () => {
    expect(() =>
      assertDeploymentIdentity({
        cwd: contract.canonicalWorktree,
        contract,
        remote: contract.remote,
        branch: contract.canonicalBranch,
        project: { orgId: "team", projectId: "wrong" },
      }),
    ).toThrow("wrong Vercel production project");
  });

  it("G: rejects a dirty public file in Hermes-only scope", () => {
    expect(() =>
      assertReleaseScope("HERMES_ONLY", ["src/features/landing/LandingPage.tsx"]),
    ).toThrow("Hermes-only release modifies public homepage surface");
  });

  it("H: rejects an old homepage reintroduced into the build artifact", () => {
    expect(() =>
      assertArtifactContract({
        indexHtml:
          '<main data-landing-v3-structure="true">Selesai urusan. plp-photo-selectors--empty BESOK SIBUK LAGI. SISTEM KOMUNITAS YANG TERASA RAPI.</main>',
        artifactText:
          "data-landing-v3-structure plp-public Selesai urusan. plp-photo-selectors--empty BESOK SIBUK LAGI. SISTEM KOMUNITAS YANG TERASA RAPI.",
        contract,
      }),
    ).toThrow("legacy homepage token");
  });

  it("rejects QA stories or server filesystem image URLs in the production artifact", () => {
    const artifact = [...contract.public.artifactMarkers, "Cerita A (pratinjau)"].join(" ");
    expect(() =>
      assertArtifactContract({
        indexHtml: '<main data-landing-v3-structure="true"></main>',
        artifactText: artifact,
        contract,
      }),
    ).toThrow("legacy homepage token");
  });

  it("rejects a public source that does not expose the V3 route contract", () => {
    expect(() =>
      assertPublicSourceContract({
        routeSource: "export function Route() { return null; }",
        componentSource: "",
        stylesheet: "",
        legacyPaths: [],
      }),
    ).toThrow("canonical PublicLanding");
  });

  it.each([
    "<CommunityEditorial />",
    "<CommunityEditorial image={communityImage} />",
    "<CommunityEditorial\n image={image}\n/>",
  ])("checks public markers with component props: %s", (editorial) => {
    expect(() =>
      assertPublicSourceContract({
        routeSource:
          'import { PublicLanding } from "@/components/PublicLanding"; return <PublicLanding />',
        componentSource: `data-landing-v3-structure="true" <HallPortal heroContent={<LandingHeroIntro />} navigation={nav} /> ${editorial} <LandingActivityCards collection={activity} /> <LandingPhotoStories collection={photos} /> <CommunityMap preview={map} />`,
        componentSources: [
          "<LandingChampions slides={slides} /> <MerchandiseEditorial products={products} /> <EditorialReviews reviews={reviews} /> <FinalCta /> <PublicFooter /> Selesai urusan. BESOK SIBUK LAGI.",
        ],
        stylesheet: ".plp-public .plp-hall-portal-hero .plp-photo-selectors .plp-closing {}",
        legacyPaths: [],
      }),
    ).not.toThrow();
  });

  it.each(["", "<CommunityEditorialOther />"])(
    "rejects absent or lookalike editorial components: %s",
    (editorial) => {
      expect(() =>
        assertPublicSourceContract({
          routeSource:
            'import { PublicLanding } from "@/components/PublicLanding"; return <PublicLanding />',
          componentSource: `data-landing-v3-structure="true" <HallPortal /> ${editorial}`,
          componentSources: [],
          stylesheet: "",
          legacyPaths: [],
        }),
      ).toThrow("missing public marker <CommunityEditorial");
    },
  );

  it("accepts a complete frontend, backend, schema, and generated API feature chain", () => {
    const files = {
      "src/features/community/CommunityForm.tsx":
        "CommunityForm api.community.getAdminCommunitySettings api.community.generateCommunityImageUploadUrl api.community.updateChampionShowcaseSlide",
      "src/lib/community-image-upload.ts": "uploadCommunityImage",
      "src/routes/community-settings.tsx": "CommunitySettingsPage",
      "src/features/community/CommunitySettingsPage.tsx":
        "CommunitySettingsPage CommunitySettingsAccessGate CommunityForm",
      "convex/community.ts":
        "export const getAdminCommunitySettings = export const generateCommunityImageUploadUrl = export const updateChampionShowcaseSlide =",
      "convex/communitySettingsHandlers.ts": "ctx.storage.generateUploadUrl",
      "convex/communityShared.ts": "ctx.storage.getUrl",
      "convex/schema.ts": "communitySettings championShowcases imageStorageId",
      "convex/_generated/api.d.ts": 'import type * as community from "../community.js"',
    };
    const registry = {
      version: 1,
      features: [
        {
          id: "community-season-image",
          routeFile: "src/routes/community-settings.tsx",
          pageEntry: "src/features/community/CommunitySettingsPage.tsx#CommunitySettingsPage",
          frontendEntry: "src/features/community/CommunityForm.tsx#CommunityForm",
          handler: "src/lib/community-image-upload.ts#uploadCommunityImage",
          backendFunctions: [
            "community:getAdminCommunitySettings",
            "community:generateCommunityImageUploadUrl",
            "community:updateChampionShowcaseSlide",
          ],
          frontendCalls: [
            "api.community.getAdminCommunitySettings",
            "api.community.generateCommunityImageUploadUrl",
            "api.community.updateChampionShowcaseSlide",
          ],
          schema: "communitySettings.championShowcases[].imageStorageId",
          storage: "Convex _storage",
          storageSources: ["convex/communitySettingsHandlers.ts", "convex/communityShared.ts"],
        },
      ],
    };
    expect(() =>
      assertFeatureDependencyContract({
        registry,
        read: (path: string) => files[path as keyof typeof files] ?? "",
        exists: (path: string) => path in files,
      }),
    ).not.toThrow();
  });

  it("requires declared storage owners to retain both upload and read APIs", () => {
    const files = {
      "src/community.tsx": "CommunityForm",
      "src/community-upload.ts": "uploadCommunityImage",
      "convex/communitySettingsHandlers.ts": "ctx.storage.generateUploadUrl",
      "convex/communityShared.ts": "",
    };
    expect(() =>
      assertFeatureDependencyContract({
        registry: {
          version: 1,
          features: [
            {
              id: "community-season-image",
              frontendEntry: "src/community.tsx#CommunityForm",
              handler: "src/community-upload.ts#uploadCommunityImage",
              storage: "Convex _storage",
              storageSources: ["convex/communitySettingsHandlers.ts", "convex/communityShared.ts"],
            },
          ],
        },
        read: (path: string) => files[path as keyof typeof files] ?? "",
        exists: (path: string) => path in files,
      }),
    ).toThrow("ctx.storage.getUrl");
  });

  it("rejects a Community route disconnected from its feature page", () => {
    expect(() =>
      assertFeatureDependencyContract({
        registry: {
          version: 1,
          features: [
            {
              id: "community-season-image",
              routeFile: "src/routes/community-settings.tsx",
              pageEntry: "src/features/community/CommunitySettingsPage.tsx#CommunitySettingsPage",
            },
          ],
        },
        read: () => "",
        exists: () => true,
      }),
    ).toThrow("route is not wired to its page");
  });

  it("fails closed when a forward-port omits the backend function", () => {
    expect(() =>
      assertFeatureDependencyContract({
        registry: {
          version: 1,
          features: [
            {
              id: "community-season-image",
              routeFile: "src/routes/community-settings.tsx",
              pageEntry: "src/features/community/CommunitySettingsPage.tsx#CommunitySettingsPage",
              frontendEntry: "src/features/community/CommunityForm.tsx#CommunityForm",
              handler: "src/lib/community-image-upload.ts#uploadCommunityImage",
              backendFunctions: ["community:updateChampionShowcaseSlide"],
              frontendCalls: ["api.community.updateChampionShowcaseSlide"],
              schema: "communitySettings.championShowcases[].imageStorageId",
              storage: "Convex _storage",
            },
          ],
        },
        read: (path: string) =>
          path === "src/features/community/CommunityForm.tsx"
            ? "CommunityForm api.community.updateChampionShowcaseSlide"
            : path === "src/routes/community-settings.tsx"
              ? "CommunitySettingsPage"
              : path === "src/features/community/CommunitySettingsPage.tsx"
                ? "CommunitySettingsPage CommunitySettingsAccessGate CommunityForm"
                : path === "src/lib/community-image-upload.ts"
                  ? "uploadCommunityImage"
                  : path === "convex/community.ts"
                    ? "ctx.storage"
                    : path === "convex/schema.ts"
                      ? "communitySettings championShowcases imageStorageId"
                      : 'import type * as community from "../community.js"',
        exists: () => true,
      }),
    ).toThrow("backend function is missing");
  });

  it("fails closed when a proven-dead duplicate returns", () => {
    expect(() =>
      assertFeatureDependencyContract({
        registry: { version: 1, deadPaths: ["src/lib/legacy.ts"], features: [] },
        read: () => "",
        exists: (path: string) => path === "src/lib/legacy.ts",
      }),
    ).toThrow("proven-dead path is present");
  });
});
