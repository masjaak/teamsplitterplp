// Maps Clerk sign-in error codes → readable Indonesian copy for the
// custom credentials form. Pure (no I/O). Clerk surfaces errors as
// `err.errors[0].code` + `.message`; the form passes those here.

const CREDENTIAL_CODES = new Set([
  "form_identifier_not_found",
  "form_password_incorrect",
  "form_param_nil",
]);

// Codes that indicate the identifier type (username) isn't accepted as
// a sign-in identifier on this Clerk instance.
const IDENTIFIER_UNSUPPORTED_CODES = new Set([
  "strategy_for_user_invalid",
  "identifier_not_allowed",
  "form_identifier_not_allowed",
]);

export function mapSignInError(code: string, message: string): string {
  if (CREDENTIAL_CODES.has(code)) {
    return "Email/username atau password salah.";
  }
  if (IDENTIFIER_UNSUPPORTED_CODES.has(code)) {
    return "Username belum aktif di sistem login untuk staging ini. Coba login pakai email dulu.";
  }
  if (code === "too_many_requests") {
    return "Kebanyakan percobaan. Coba lagi sebentar ya pak.";
  }
  if (code === "session_exists") {
    return "Lu udah login. Refresh halaman aja pak.";
  }
  // Unknown code — prefer the server message if it's present + readable.
  const trimmed = message?.trim();
  if (trimmed && trimmed.length > 0) return trimmed;
  return "Gagal login. Coba lagi sebentar pak.";
}
