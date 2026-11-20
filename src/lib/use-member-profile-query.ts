import { useAuth } from "@clerk/tanstack-react-start";
import { useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";
import {
  getSupabaseMemberAuthEnvFromVite,
  isSupabaseDevMemberSelfEnabled,
  readMyProfileFromSupabaseDev,
  type SupabaseSelfProfile,
} from "@/lib/plp-supabase-member-self";

export type MemberProfileQueryResult = (SupabaseSelfProfile & { _id: string }) | null | undefined;

export function useMemberProfileQuery(clerkUserId: string | undefined, enabled: boolean) {
  const { getToken } = useAuth();
  const env = getSupabaseMemberAuthEnvFromVite();
  const useSupabaseMemberSelf = isSupabaseDevMemberSelfEnabled(env);
  const supabaseProfile = useTanstackQuery({
    queryKey: ["plp_member_self_v1", clerkUserId],
    queryFn: async () => {
      const profile = await readMyProfileFromSupabaseDev(env, () => getToken());
      return profile ? { ...profile, _id: profile.id } : null;
    },
    enabled: useSupabaseMemberSelf && enabled && Boolean(clerkUserId),
    retry: false,
  });
  const convexProfile = useConvexQuery(
    anyApi.profiles.getMyProfile,
    !useSupabaseMemberSelf && enabled && clerkUserId ? { clerkUserId } : "skip",
  ) as MemberProfileQueryResult;

  if (useSupabaseMemberSelf && supabaseProfile.error) throw supabaseProfile.error;
  return useSupabaseMemberSelf ? (supabaseProfile.data as MemberProfileQueryResult) : convexProfile;
}
