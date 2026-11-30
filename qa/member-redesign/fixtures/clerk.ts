// Harness-only Clerk stand-in: records calls instead of opening real modals.
const calls: string[] = ((window as unknown as { __clerkCalls: string[] }).__clerkCalls = []);
const clerk = {
  openUserProfile: () => calls.push("openUserProfile"),
  signOut: async () => calls.push("signOut"),
};
export const useClerk = () => clerk;
export const useUser = () => ({
  isLoaded: true,
  isSignedIn: true,
  user: {
    id: "user_fixture",
    fullName: null,
    firstName: null,
    username: null,
    primaryEmailAddress: { emailAddress: "pak@example.com" },
    imageUrl: "",
  },
});
export const useAuth = () => ({ isLoaded: true, isSignedIn: true, userId: "user_fixture" });
// Auth-page components/hooks referenced elsewhere in the app graph; never rendered by Admin fixtures.
const Unused = () => null;
export const SignIn = Unused;
export const SignUp = Unused;
export const TaskChooseOrganization = Unused;
export const TaskResetPassword = Unused;
export const TaskSetupMFA = Unused;
export const useSession = () => ({ isLoaded: true, isSignedIn: true, session: null });
export const useSignIn = () => ({ isLoaded: true, signIn: null, setActive: async () => {} });
