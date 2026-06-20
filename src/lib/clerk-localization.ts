// Indonesian localization for Clerk's prebuilt <SignIn> / <SignUp>.
//
// Why this exists: the identifier field label on the prebuilt sign-in
// card is chosen by Clerk based on which sign-in identifiers are
// enabled on the Clerk DASHBOARD — NOT by our code. We can only
// localize the text of whichever label Clerk decides to render:
//
//   dashboard: email only        → formFieldLabel__emailAddress
//   dashboard: email + username   → formFieldLabel__emailAddress_username
//
// We deliberately localize BOTH so the copy is always truthful:
//   - "Email" while only email sign-in is enabled (no false promise)
//   - "Email atau Username" the moment username sign-in is turned on
//     in the dashboard — zero further code change needed.
//
// Pure data object (see clerk-localization.test.ts). Passed to
// <ClerkProvider localization={plpClerkLocalization}>.
//
// Typed loosely as Record<string, string> because the full Clerk
// LocalizationResource is a deep partial; we only override a handful
// of leaf keys and ClerkProvider accepts a partial.

export const plpClerkLocalization: Record<string, string> = {
  // ---- Identifier field (the crux of the username-login UX) ----
  formFieldLabel__emailAddress: "Email",
  formFieldLabel__emailAddress_username: "Email atau Username",
  formFieldLabel__username: "Username",
  formFieldInputPlaceholder__emailAddress: "Masukkan email",
  formFieldInputPlaceholder__emailAddress_username:
    "Masukkan email atau username",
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
