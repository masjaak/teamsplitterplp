// Indonesian localization for Clerk's prebuilt <SignIn> / <SignUp>.
//
// The sign-in identifier field label is chosen by Clerk based on which
// sign-in identifiers are enabled on the dashboard:
//   email only          → formFieldLabel__emailAddress
//   email + username     → formFieldLabel__emailAddress_username
//   (generic identifier) → formFieldLabel__identifier
//
// PLP intends username login, so we force ALL of these to read
// "Email atau Username" — the field reads correctly no matter which
// key Clerk picks. (Trade-off: on sign-up, the email field also reads
// "Email atau Username"; acceptable since members may set a username.)
//
// IMPORTANT: this only changes the LABEL. For username login to
// actually WORK, "username" must be enabled as a SIGN-IN identifier on
// the Clerk instance staging uses (the pk_test dev instance) — that's
// a dashboard setting, not code.
//
// Pure data object (see clerk-localization.test.ts). Passed to
// <ClerkProvider localization={plpClerkLocalization}>. Localization is
// ClerkProvider-global; <SignIn> has no per-component localization prop
// in this Clerk version.

export const plpClerkLocalization: Record<string, string> = {
  // ---- Identifier field (the crux of the username-login UX) ----
  formFieldLabel__emailAddress: "Email atau Username",
  formFieldLabel__emailAddress_username: "Email atau Username",
  formFieldLabel__identifier: "Email atau Username",
  formFieldLabel__username: "Username",
  formFieldInputPlaceholder__emailAddress: "Masukkan email atau username",
  formFieldInputPlaceholder__emailAddress_username:
    "Masukkan email atau username",
  formFieldInputPlaceholder__identifier: "Masukkan email atau username",
  formFieldInputPlaceholder__username: "Masukkan username",

  // ---- Password field ----
  formFieldLabel__password: "Password",
  formFieldInputPlaceholder__password: "Masukkan password",

  // ---- Primary actions ----
  formButtonPrimary: "Lanjut",
  signIn_start_actionText: "Belum punya akun?",
  signIn_start_actionLink: "Daftar dulu Pak",
  signUp_start_actionText: "Sudah punya akun?",
  signUp_start_actionLink: "Masuk",
};
