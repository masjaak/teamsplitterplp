// Harness-only Clerk stand-in: records calls instead of opening real modals.
const calls: string[] = ((window as unknown as { __clerkCalls: string[] }).__clerkCalls = []);
const clerk = { openUserProfile: () => calls.push("openUserProfile"), signOut: async () => calls.push("signOut") };
export const useClerk = () => clerk;
export const useUser = () => ({ isLoaded: true, isSignedIn: true, user: { id: "user_fixture", fullName: "Pak Fixture" } });
export const useAuth = () => ({ isLoaded: true, isSignedIn: true, userId: "user_fixture" });
