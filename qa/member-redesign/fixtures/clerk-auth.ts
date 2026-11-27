// Port-5198 harness only: clerk.ts plus inert stand-ins for Clerk's form
// components. The stand-in is labelled; it is NOT evidence of Clerk styling.
import { createElement } from "react";
export * from "./clerk";
const placeholder = (name: string) => () =>
  createElement(
    "p",
    { className: "plp-m-feedback", "data-clerk-placeholder": name },
    `${name}: formulir Clerk tidak dirender di harness (butuh kunci Clerk).`,
  );
export const SignIn = placeholder("SignIn");
export const SignUp = placeholder("SignUp");
export const TaskChooseOrganization = placeholder("TaskChooseOrganization");
export const TaskResetPassword = placeholder("TaskResetPassword");
export const TaskSetupMFA = placeholder("TaskSetupMFA");
// ?state=expired: Clerk reports a session object whose status is "expired".
export const useSession = () =>
  location.search.includes("state=expired")
    ? { isLoaded: true, session: { status: "expired", currentTask: undefined } }
    : { isLoaded: true, session: null };
// Recovery walk-through: every step resolves; ?fail=1 returns a Clerk-shaped error.
const fail = () =>
  location.search.includes("fail=1") ? { error: { code: "form_code_incorrect" } } : {};
const recoverySignIn = {
  status: "complete",
  create: async () => fail(),
  reset: async () => {},
  finalize: async () => ({}),
  resetPasswordEmailCode: {
    sendCode: async () => ({}),
    verifyCode: async () => fail(),
    submitPassword: async () => ({}),
  },
};
export const useSignIn = () => ({
  isLoaded: true,
  fetchStatus: "idle",
  signIn: recoverySignIn,
  setActive: async () => {},
});
