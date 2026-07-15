import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const source = readFileSync(resolve(ROOT, "src/routes/__root.tsx"), "utf8");

describe("root Clerk boot UI", () => {
  it("renders controlled visible loading and terminal copy", () => {
    expect(source).toContain("Menyiapkan sesi login...");
    expect(source).toContain("Tunggu sebentar, Pak. Sistem sedang menyambungkan akun.");
    expect(source).toContain("Sesi login belum berhasil dimuat.");
    expect(source).toContain("Coba muat ulang halaman atau buka kembali lewat pakloginpak.web.id.");
    expect(source).toContain("Coba Lagi");
  });

  it("uses the resolver without nesting slow/error states under the expired hold", () => {
    expect(source).toContain("getRootBootState({");
    expect(source).not.toContain("hydrationPhase === \"neutral\" && !isAppLaunchRoute && !bootHoldElapsed");
  });

  it("keeps app-launch inside the shared neutral hydration branch", () => {
    expect(source).not.toContain("const appContent = isAppLaunchRoute ?");
    expect(source).toContain("const canRenderWithoutAuth =\n    isAppLaunchRoute ||");
  });

  it("introduces no destructive recovery", () => {
    expect(source).not.toContain("localStorage.clear");
    expect(source).not.toContain("sessionStorage.clear");
    expect(source).not.toContain("caches.delete");
    expect(source).not.toContain("unregister()");
    expect(source).not.toContain("document.cookie");
  });

  it("keeps the root body measurable while fixed boot overlays render", () => {
    expect(source).toContain('<body className="min-h-screen">');
  });
});
