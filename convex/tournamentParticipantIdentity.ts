type DbCtx = { db: any };

export async function resolveTournamentParticipantIdentity(
  ctx: DbCtx,
  player: any,
  fallback?: string,
) {
  let profile = player?.profileId ? await ctx.db.get(player.profileId) : null;
  if (!profile && player?.clerkUserId) {
    profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q: any) => q.eq("clerkUserId", player.clerkUserId))
      .unique();
  }
  const displayName =
    profile?.ingameNicknameDisplay?.trim() ||
    profile?.plpUsername?.trim() ||
    profile?.displayName?.trim() ||
    profile?.whatsappName?.trim() ||
    profile?.ingameNickname?.trim() ||
    player?.nickname?.trim() ||
    player?.name?.trim() ||
    fallback?.trim() ||
    "Member PLP";
  const blocked =
    profile?.moderationStatus === "blocked" ||
    profile?.memberStatus === "banned" ||
    profile?.memberStatus === "rejected";
  return {
    sourceProfileId: profile?._id,
    displayName,
    profileUsername: profile?.plpUsername?.trim() || undefined,
    avatarUrl: profile?.avatar?.trim() || undefined,
    identityStatus: !profile
      ? "unresolved_profile"
      : blocked
        ? "ineligible"
        : profile.avatar?.trim()
          ? "complete"
          : "partial_identity",
  };
}
