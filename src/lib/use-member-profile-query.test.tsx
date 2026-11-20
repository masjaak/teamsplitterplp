import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  useConvexQuery: vi.fn(),
  useTanstackQuery: vi.fn(),
}));

vi.mock("@clerk/tanstack-react-start", () => ({ useAuth: mocks.useAuth }));
vi.mock("convex/react", () => ({ useQuery: mocks.useConvexQuery }));
vi.mock("convex/server", () => ({ anyApi: { profiles: { getMyProfile: "profiles.getMyProfile" } } }));
vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useTanstackQuery }));

import { useMemberProfileQuery } from "./use-member-profile-query";

describe("useMemberProfileQuery", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "staging");
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_SELF", "false");
    vi.stubEnv("VITE_SUPABASE_URL", "https://rlbyswuwtbhssbicgeao.supabase.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    mocks.useAuth.mockReturnValue({ getToken: vi.fn(async () => "session.jwt") });
    mocks.useConvexQuery.mockReturnValue(null);
    mocks.useTanstackQuery.mockReturnValue({ data: undefined, error: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("uses the Clerk-backed DEV read and skips the Convex profile query when opted in", () => {
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_SELF", "true");

    useMemberProfileQuery("user_test", true);

    expect(mocks.useConvexQuery).toHaveBeenCalledWith("profiles.getMyProfile", "skip");
    expect(mocks.useTanstackQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ["plp_member_self_v1", "user_test"],
        enabled: true,
        retry: false,
      }),
    );
  });

  it("keeps the existing Convex query when the staging flag is off", () => {
    useMemberProfileQuery("user_test", true);

    expect(mocks.useConvexQuery).toHaveBeenCalledWith("profiles.getMyProfile", {
      clerkUserId: "user_test",
    });
    expect(mocks.useTanstackQuery).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it("does not issue either backend query until the caller is ready", () => {
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_SELF", "true");

    useMemberProfileQuery("user_test", false);

    expect(mocks.useConvexQuery).toHaveBeenCalledWith("profiles.getMyProfile", "skip");
    expect(mocks.useTanstackQuery).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it("throws Supabase failures instead of treating them as a missing profile", () => {
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_SELF", "true");
    mocks.useTanstackQuery.mockReturnValue({ data: undefined, error: new Error("HTTP 401") });

    expect(() => useMemberProfileQuery("user_test", true)).toThrow("HTTP 401");
  });
});
