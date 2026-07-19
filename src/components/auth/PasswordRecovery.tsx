import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "@tanstack/react-router";
import { useSignIn } from "@clerk/tanstack-react-start";

import {
  getRecoveryErrorMessage,
  getResendSeconds,
  isHiddenAccountLookupError,
  normalizeRecoveryEmail,
  transitionPasswordRecovery,
  type PasswordRecoveryPhase,
  type PasswordRecoveryStep,
} from "@/lib/password-recovery";

const RESEND_COOLDOWN_MS = 30_000;

type RecoveryAction = "sending" | "verifying" | "resending" | "saving" | "finalizing";

export function PasswordRecovery({
  redirectUrl,
  onBackToSignIn,
}: {
  redirectUrl: string;
  onBackToSignIn: () => void;
}) {
  const router = useRouter();
  const { signIn, fetchStatus } = useSignIn();
  const [step, setStep] = useState<PasswordRecoveryStep>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [action, setAction] = useState<RecoveryAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resendDeadline, setResendDeadline] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const actionInFlight = useRef(false);
  const resendSeconds = getResendSeconds(resendDeadline, now);
  const busy = action !== null || fetchStatus === "fetching";

  useEffect(() => {
    if (resendSeconds === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  const move = (event: Parameters<typeof transitionPasswordRecovery>[1]) => {
    setStep((current) => transitionPasswordRecovery(current, event));
    setError(null);
  };

  const startAction = (next: RecoveryAction) => {
    if (actionInFlight.current) return false;
    actionInFlight.current = true;
    setAction(next);
    setError(null);
    return true;
  };

  const finishAction = () => {
    actionInFlight.current = false;
    setAction(null);
  };

  const showError = (value: unknown, phase: PasswordRecoveryPhase) => {
    const codeValue =
      value && typeof value === "object" && "code" in value
        ? String((value as { code?: unknown }).code ?? "")
        : undefined;
    setError(getRecoveryErrorMessage(codeValue, phase));
    return codeValue;
  };

  const beginCooldown = () => {
    const deadline = Date.now() + RESEND_COOLDOWN_MS;
    setNow(Date.now());
    setResendDeadline(deadline);
  };

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    if (!startAction("sending")) return;
    try {
      const normalizedEmail = normalizeRecoveryEmail(email);
      setEmail(normalizedEmail);
      const createResult = await signIn.create({ identifier: normalizedEmail });
      if (createResult.error) {
        const codeValue = showError(createResult.error, "send");
        if (isHiddenAccountLookupError(codeValue)) {
          beginCooldown();
          move("code_sent");
        }
        return;
      }
      const sendResult = await signIn.resetPasswordEmailCode.sendCode();
      if (sendResult.error) {
        showError(sendResult.error, "send");
        return;
      }
      beginCooldown();
      move("code_sent");
    } catch (caught) {
      showError(caught, "send");
    } finally {
      finishAction();
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    if (!startAction("verifying")) return;
    try {
      const result = await signIn.resetPasswordEmailCode.verifyCode({ code: code.trim() });
      if (result.error) {
        showError(result.error, "verify");
        return;
      }
      move("code_verified");
    } catch (caught) {
      showError(caught, "verify");
    } finally {
      finishAction();
    }
  }

  async function resendCode() {
    if (resendSeconds > 0 || !startAction("resending")) return;
    try {
      const result = await signIn.resetPasswordEmailCode.sendCode();
      if (result.error) {
        showError(result.error, "resend");
        return;
      }
      beginCooldown();
    } catch (caught) {
      showError(caught, "resend");
    } finally {
      finishAction();
    }
  }

  async function finalizeSession() {
    if (!startAction("finalizing")) return;
    try {
      const result = await signIn.finalize({
        navigate: async ({ session, decorateUrl }) => {
          onBackToSignIn();
          const destination = decorateUrl(session.currentTask ? "/sign-in" : redirectUrl);
          if (destination.startsWith("http")) {
            window.location.assign(destination);
            return;
          }
          await router.navigate({ href: destination, replace: true });
        },
      });
      if (result.error) showError(result.error, "finalize");
    } catch (caught) {
      showError(caught, "finalize");
    } finally {
      finishAction();
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    if (password !== confirmation) {
      setError("Konfirmasi password belum sama dengan password baru.");
      return;
    }
    if (!startAction("saving")) return;
    try {
      const result = await signIn.resetPasswordEmailCode.submitPassword({ password });
      if (result.error) {
        showError(result.error, "password");
        return;
      }
      if (signIn.status !== "complete") {
        setError("Reset password belum selesai. Coba lagi.");
        return;
      }
      move("password_saved");
    } catch (caught) {
      showError(caught, "password");
    } finally {
      finishAction();
    }
    await finalizeSession();
  }

  const backToLogin = () => {
    if (busy) return;
    void signIn.reset();
    onBackToSignIn();
  };

  const changeEmail = () => {
    if (busy) return;
    void signIn.reset();
    setCode("");
    setPassword("");
    setConfirmation("");
    setResendDeadline(0);
    move("change_email");
  };

  return (
    <section aria-live="polite">
      {step === "email" && (
        <form onSubmit={sendCode}>
          <RecoveryHeading
            title="Reset Password"
            description="Masukkan email yang digunakan untuk akun Pak Login Pak."
          />
          <label htmlFor="recovery-email" className="mt-5 block text-sm font-medium">
            Email
          </label>
          <input
            id="recovery-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="soft-input mt-1.5 w-full"
          />
          <RecoveryError message={error} />
          <button type="submit" disabled={busy} className="soft-button-primary mt-5 min-h-11 w-full">
            {action === "sending" ? "Mengirim kode..." : "Kirim Kode Reset"}
          </button>
          <BackToLogin onClick={backToLogin} disabled={busy} />
        </form>
      )}

      {step === "code" && (
        <form onSubmit={verifyCode}>
          <RecoveryHeading
            title="Masukkan Kode Verifikasi"
            description="Kami mengirimkan kode ke email akun tersebut."
          />
          <p className="mt-3 text-xs text-[var(--ink-secondary)]">
            Jika email terdaftar, kode reset akan dikirimkan.
          </p>
          <label htmlFor="recovery-code" className="mt-5 block text-sm font-medium">
            Kode Verifikasi
          </label>
          <input
            id="recovery-code"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="soft-input mt-1.5 w-full"
          />
          <RecoveryError message={error} />
          <button type="submit" disabled={busy} className="soft-button-primary mt-5 min-h-11 w-full">
            {action === "verifying" ? "Memverifikasi..." : "Verifikasi Kode"}
          </button>
          <button
            type="button"
            disabled={busy || resendSeconds > 0}
            onClick={() => void resendCode()}
            className="soft-button-secondary mt-3 min-h-11 w-full"
          >
            {action === "resending"
              ? "Mengirim ulang..."
              : resendSeconds > 0
                ? `Kirim ulang dalam ${resendSeconds} detik`
                : "Kirim Ulang Kode"}
          </button>
          <button type="button" disabled={busy} onClick={changeEmail} className="mt-3 min-h-11 w-full text-sm underline">
            Ganti Email
          </button>
          <BackToLogin onClick={backToLogin} disabled={busy} />
        </form>
      )}

      {step === "password" && (
        <form onSubmit={savePassword}>
          <RecoveryHeading
            title="Buat Password Baru"
            description="Gunakan password baru untuk akun Pak Login Pak."
          />
          <PasswordField
            id="recovery-password"
            label="Password Baru"
            value={password}
            show={showPassword}
            onChange={setPassword}
          />
          <PasswordField
            id="recovery-confirmation"
            label="Konfirmasi Password Baru"
            value={confirmation}
            show={showPassword}
            onChange={setConfirmation}
          />
          <button
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            className="mt-3 min-h-11 text-sm underline"
            aria-pressed={showPassword}
          >
            {showPassword ? "Sembunyikan password" : "Tampilkan password"}
          </button>
          <RecoveryError message={error} />
          <button type="submit" disabled={busy} className="soft-button-primary mt-4 min-h-11 w-full">
            {action === "saving" ? "Menyimpan password..." : "Simpan Password Baru"}
          </button>
          <button type="button" disabled={busy} onClick={changeEmail} className="mt-3 min-h-11 w-full text-sm underline">
            Ganti Email
          </button>
          <BackToLogin onClick={backToLogin} disabled={busy} />
        </form>
      )}

      {step === "success" && (
        <div className="text-center">
          <RecoveryHeading
            title="Password berhasil diperbarui."
            description="Silakan lanjut masuk ke akun Pak Login Pak."
          />
          <RecoveryError message={error} />
          <button
            type="button"
            disabled={busy}
            onClick={() => void finalizeSession()}
            className="soft-button-primary mt-5 min-h-11 w-full"
          >
            {action === "finalizing" ? "Mengaktifkan sesi..." : "Lanjut Masuk"}
          </button>
        </div>
      )}
    </section>
  );
}

function RecoveryHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="text-center">
      <h2 className="text-lg font-semibold text-[var(--ink)]">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">{description}</p>
    </div>
  );
}

function RecoveryError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="mt-3 text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

function BackToLogin({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="mt-3 min-h-11 w-full text-sm underline">
      Kembali ke Login
    </button>
  );
}

function PasswordField({
  id,
  label,
  value,
  show,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  show: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id} className="mt-5 block text-sm font-medium">
      {label}
      <input
        id={id}
        type={show ? "text" : "password"}
        autoComplete="new-password"
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="soft-input mt-1.5 w-full"
      />
    </label>
  );
}
