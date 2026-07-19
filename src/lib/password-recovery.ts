export type PasswordRecoveryStep = "email" | "code" | "password" | "success";
export type PasswordRecoveryEvent =
  | "code_sent"
  | "code_verified"
  | "password_saved"
  | "change_email"
  | "restart";
export type PasswordRecoveryPhase = "send" | "verify" | "resend" | "password" | "finalize";

const TRANSITIONS: Record<
  PasswordRecoveryStep,
  Partial<Record<PasswordRecoveryEvent, PasswordRecoveryStep>>
> = {
  email: { code_sent: "code" },
  code: { code_verified: "password", change_email: "email" },
  password: { password_saved: "success", change_email: "email" },
  success: { restart: "email" },
};

export function transitionPasswordRecovery(
  step: PasswordRecoveryStep,
  event: PasswordRecoveryEvent,
): PasswordRecoveryStep {
  const next = TRANSITIONS[step][event];
  if (!next) throw new Error(`Invalid password recovery transition: ${step} + ${event}`);
  return next;
}

export function normalizeRecoveryEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function getResendSeconds(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function isHiddenAccountLookupError(code: string | undefined): boolean {
  return code === "form_identifier_not_found" || code === "form_identifier_exists";
}

export function getRecoveryErrorMessage(
  code: string | undefined,
  phase: PasswordRecoveryPhase,
): string | null {
  if (phase === "send" && isHiddenAccountLookupError(code)) return null;
  if (code === "form_code_incorrect") return "Kode verifikasi belum benar. Coba periksa lagi.";
  if (code === "verification_expired" || code === "form_code_expired") {
    return "Kode verifikasi sudah kedaluwarsa. Kirim ulang kode untuk melanjutkan.";
  }
  if (code === "too_many_requests" || code === "rate_limit_exceeded") {
    return "Terlalu banyak percobaan. Tunggu sebentar sebelum mencoba lagi.";
  }
  if (
    code === "form_password_pwned" ||
    code === "form_password_length_too_short" ||
    code === "form_password_length_too_long" ||
    code === "form_password_size_in_bytes_exceeded" ||
    code === "form_password_not_strong_enough"
  ) {
    return "Password belum memenuhi aturan keamanan. Gunakan password lain yang lebih kuat.";
  }
  if (phase === "verify") return "Kode belum berhasil diverifikasi. Coba lagi.";
  if (phase === "password") return "Password baru belum berhasil disimpan. Coba lagi.";
  if (phase === "finalize") return "Sesi login belum berhasil diaktifkan. Coba lanjut masuk lagi.";
  return "Kode reset belum berhasil dikirim. Coba lagi sebentar lagi.";
}
