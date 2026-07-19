import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { resolveMemberTab } from "./member-shell";

const rootSource = readFileSync("src/routes/__root.tsx", "utf8");
const shellSource = readFileSync("src/components/MobileShell.tsx", "utf8");
const roomSource = readFileSync("src/routes/room.$roomCode.tsx", "utf8");

describe("member shell route resolver", () => {
  it.each([
    ["/home", "home"],
    ["/home/feed", "home"],
    ["/jadwal", "room"],
    ["/jadwal/archive", "room"],
    ["/room", "room"],
    ["/room/SEASON-8", "room"],
    ["/room/SEASON-8/bracket", "room"],
    ["/map", "map"],
    ["/history/matches", "history"],
    ["/profile", "profile"],
    ["/inbox", "inbox"],
    ["/inbox/jh76abcDEF_1234567890", "inbox"],
  ] as const)("maps %s to the %s tab", (pathname, tab) => {
    expect(resolveMemberTab(pathname)).toBe(tab);
  });

  it.each(["/", "/admin", "/roommate", "/jadwal-lama", "/profiles"])(
    "does not match unrelated path %s",
    (pathname) => {
      expect(resolveMemberTab(pathname)).toBeNull();
    },
  );
});

describe("member shell integration", () => {
  it("uses the same resolver for shell membership and active navigation", () => {
    expect(rootSource).toContain("const showMobileShell = resolveMemberTab(pathname) !== null;");
    expect(shellSource).toContain("const activeTab = resolveMemberTab(pathname);");
    expect(shellSource).toContain("const active = activeTab === tab.id;");
    expect(rootSource).not.toContain("const memberShellRoutes =");
  });

  it("preserves public detail access and eligibility before selecting the member shell", () => {
    expect(rootSource).toContain(
      'const isPublicRoomRoute = pathname === "/room" || pathname.startsWith("/room/");',
    );
    expect(
      rootSource.indexOf("if (profile !== null && !canAccessMemberFeature(profile)"),
    ).toBeLessThan(rootSource.indexOf("const showMobileShell = resolveMemberTab(pathname)"));
    expect(rootSource.match(/anyApi\.profiles\.getMyProfile/g)).toHaveLength(1);
    expect(roomSource.match(/anyApi\.profiles\.getMyProfile/g)).toHaveLength(1);
  });

  it("keeps the signed-in public Room detail boundary inside the member shell", () => {
    expect(rootSource).toContain("const { isLoaded: clerkLoaded, isSignedIn } = useAuth();");
    expect(rootSource).toContain(
      'const showPublicRoomShell = isSignedIn && pathname.startsWith("/room/");',
    );

    const publicBranch = rootSource.slice(
      rootSource.indexOf('{hydrationPhase === "public" && ('),
      rootSource.indexOf('{hydrationPhase === "auth-ready"'),
    );
    expect(publicBranch).toMatch(
      /showPublicRoomShell \? \(\s*<MobileShell>\s*<RouteErrorBoundary key=\{pathname\}>\s*<Outlet \/>\s*<\/RouteErrorBoundary>\s*<\/MobileShell>/,
    );
    expect(publicBranch).toMatch(
      /<\/MobileShell>\s*\) : \(\s*<RouteErrorBoundary key=\{pathname\}>\s*<Outlet \/>\s*<\/RouteErrorBoundary>/,
    );
  });

  it("reserves the native safe area and keeps the detail back link canonical", () => {
    expect(shellSource).toContain(
      "pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-[calc(6rem+env(safe-area-inset-bottom))]",
    );
    expect(roomSource).toMatch(/<Link\s+to="\/jadwal"[\s\S]*?← Kembali ke daftar room/);
  });
});
