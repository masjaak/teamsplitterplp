export type MemberTab = "home" | "room" | "map" | "history" | "profile" | "inbox";

const MEMBER_TAB_PATHS = [
  { tab: "home", roots: ["/home"] },
  { tab: "room", roots: ["/jadwal", "/room"] },
  { tab: "map", roots: ["/map"] },
  { tab: "history", roots: ["/history"] },
  { tab: "profile", roots: ["/profile"] },
  { tab: "inbox", roots: ["/inbox", "/inbox_"] },
] as const satisfies ReadonlyArray<{ tab: MemberTab; roots: readonly string[] }>;

export function resolveMemberTab(pathname: string): MemberTab | null {
  return (
    MEMBER_TAB_PATHS.find(({ roots }) =>
      roots.some((root) => pathname === root || pathname.startsWith(root + "/")),
    )?.tab ?? null
  );
}
