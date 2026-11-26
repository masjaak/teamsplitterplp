import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import middleware from "../../middleware";

const { query, endpoints } = vi.hoisted(() => ({ query: vi.fn(), endpoints: [] as string[] }));
vi.mock("./plp-runtime-client", () => ({
  PlpRuntimeClient: class {
    query = query;
    constructor(endpoint: string) { endpoints.push(endpoint); }
  },
}));

const shell = '<html><head><title>PLP</title><meta property="og:title" content="PLP"/><meta property="og:image" content="/og-image.png"/></head><body><div data-spa-startup="true">Loading</div></body></html>';
const homepage = shell.replace('<div data-spa-startup="true">Loading</div>', '<main data-homepage="true">Homepage</main>');
let requestedPaths: string[];

beforeEach(() => {
  requestedPaths = [];
  vi.stubEnv("VITE_SUPABASE_URL", "https://suvtgnqkjbafvaqcnpes.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
  endpoints.length = 0;
  query.mockReset();
  query.mockResolvedValue(null);
  vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
    requestedPaths.push(url.pathname);
    return new Response(url.pathname === "/_shell.html" ? shell : homepage);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

// Direct navigation -> SPA startup -> client route hydration. OG enrichment
// may change the head, but must retain the SPA startup body, never homepage DOM.
describe("Edge metadata preserves the route hydration shell", () => {
  it.each(["/room/missing", "/room/example/bracket", "/distribution-map"])("serves the SPA shell for %s", async (path) => {
    const response = await middleware(new Request(`https://pakloginpak.web.id${path}`));
    expect(response?.status).toBe(200);
    expect(requestedPaths).toEqual(["/_shell.html"]);
    const html = await response!.text();
    expect(html).toContain('data-spa-startup="true"');
    expect(html).not.toContain('data-homepage="true"');
    expect(html).toContain(`property="og:url" content="https://pakloginpak.web.id${path}"`);
  });

  it("retains room metadata and branded image while serving the SPA body", async () => {
    query.mockResolvedValueOnce({title:"Example room",status:"Closed",ogImageUrl:"https://example.com/team.png"})
      .mockResolvedValueOnce(null).mockResolvedValueOnce(10);
    const response = await middleware(new Request("https://pakloginpak.web.id/room/example"));
    const html = await response!.text();
    expect(html).toContain("Example room · Form sudah ditutup");
    expect(html).toContain('content="https://example.com/team.png"');
    expect(html).toContain('data-spa-startup="true"');
    expect(response!.headers.get("x-plp-og")).toBe("room");
  });

  it("keeps the hydration shell when the runtime lookup fails", async () => {
    query.mockRejectedValue(new Error("isolated lookup failure"));
    const response = await middleware(new Request("https://pakloginpak.web.id/room/example"));
    expect(await response!.text()).toContain('data-spa-startup="true"');
    expect(response!.headers.get("x-plp-og-reason")).toBe("runtime-error");
    expect(endpoints).toEqual(["https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-runtime"]);
  });

  it("falls through to the platform rewrite if the shell is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("unavailable", {status:503})));
    expect(await middleware(new Request("https://pakloginpak.web.id/room/example"))).toBeUndefined();
    expect(query).not.toHaveBeenCalled();
  });

  it("does not intercept the homepage or admin pages", async () => {
    for (const path of ["/", "/admin/community-settings"]) {
      expect(await middleware(new Request(`https://pakloginpak.web.id${path}`))).toBeUndefined();
    }
    expect(requestedPaths).toEqual([]);
  });
});
