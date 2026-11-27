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
export const useSession = () => ({ isLoaded: true, session: null });
export const useSignIn = () => ({ isLoaded: true, signIn: null, setActive: async () => {} });
