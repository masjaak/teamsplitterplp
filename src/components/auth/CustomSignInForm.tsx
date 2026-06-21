// Custom credentials sign-in form (Clerk "signals" / Future API).
//
// Why custom: Clerk's prebuilt <SignIn> renders the identifier input as
// type="email", so the browser blocks usernames with native email-format
// validation before Clerk sees them. This form uses a plain type="text"
// identifier + the signals API so email OR username can be submitted.
//
// API (this Clerk version):
//   const { signIn } = useSignIn();                  // SignInFutureResource
//   await signIn.password({ identifier, password });  // → { error }
//   await signIn.finalize();                          // activate session
//   await signIn.sso({ strategy, redirectUrl, redirectCallbackUrl });
//
// OAuth (Google/Discord), forgot-password hint, and sign-up link are
// preserved.
//
// NOTE: username LOGIN still requires "username" enabled as a sign-in
// identifier on the Clerk instance (dashboard). This form removes the
// browser-side block; if the instance rejects username, mapSignInError
// surfaces an actionable message.

import { useState } from "react";
import { useSignIn } from "@clerk/tanstack-react-start";
import { Loader2 } from "lucide-react";
import { mapSignInError } from "@/lib/sign-in-error";

type ClerkLikeError = { code?: string; message?: string } | null | undefined;

function readError(err: unknown): { code: string; message: string } {
  // Signals methods return { error }; thrown errors may have .errors[].
  const e = err as { errors?: Array<{ code?: string; message?: string }> };
  const first = e?.errors?.[0];
  return { code: first?.code ?? "", message: first?.message ?? "" };
}

export function CustomSignInForm({
  redirectTo,
  signUpUrl = "/sign-up",
}: {
  redirectTo: string;
  signUpUrl?: string;
}) {
  const { signIn } = useSignIn();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<"google" | "discord" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = !!signIn;
  const disabled = !ready || submitting || oauthBusy !== null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || submitting) return;
    setError(null);
    const id = identifier.trim();
    if (!id || !password) {
      setError("Isi email/username sama password-nya dulu pak.");
      return;
    }
    setSubmitting(true);
    try {
      const { error: pwErr } = await signIn.password({
        identifier: id,
        password,
      });
      const ce = pwErr as ClerkLikeError;
      if (ce) {
        setError(mapSignInError(ce.code ?? "", ce.message ?? ""));
        setSubmitting(false);
        return;
      }
      // Success → activate the new session, then hard-nav so the auth
      // gate re-evaluates cleanly.
      await signIn.finalize();
      if (typeof window !== "undefined") window.location.replace(redirectTo);
    } catch (err) {
      const { code, message } = readError(err);
      setError(mapSignInError(code, message));
      setSubmitting(false);
    }
  };

  const handleOAuth = async (provider: "google" | "discord") => {
    if (!ready || oauthBusy) return;
    setError(null);
    setOauthBusy(provider);
    try {
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const { error: ssoErr } = await signIn.sso({
        strategy: provider === "google" ? "oauth_google" : "oauth_discord",
        redirectUrl: `${origin}${redirectTo}`,
        redirectCallbackUrl: `${origin}/sign-in`,
      });
      const ce = ssoErr as ClerkLikeError;
      if (ce) {
        setError(mapSignInError(ce.code ?? "", ce.message ?? ""));
        setOauthBusy(null);
      }
      // On success the browser redirects to the provider — no more code runs.
    } catch (err) {
      const { code, message } = readError(err);
      setError(mapSignInError(code, message));
      setOauthBusy(null);
    }
  };

  return (
    <div className="soft-card p-6 sm:p-7">
      {/* OAuth */}
      <div className="grid gap-2">
        <button
          type="button"
          onClick={() => handleOAuth("google")}
          disabled={disabled}
          className="soft-button-secondary inline-flex w-full items-center justify-center gap-2 disabled:opacity-50"
        >
          {oauthBusy === "google" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : null}
          Lanjut pakai Google
        </button>
        <button
          type="button"
          onClick={() => handleOAuth("discord")}
          disabled={disabled}
          className="soft-button-secondary inline-flex w-full items-center justify-center gap-2 disabled:opacity-50"
        >
          {oauthBusy === "discord" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : null}
          Lanjut pakai Discord
        </button>
      </div>

      <div className="my-4 flex items-center gap-3">
        <span className="h-px flex-1 bg-[var(--line)]" />
        <span className="text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          atau
        </span>
        <span className="h-px flex-1 bg-[var(--line)]" />
      </div>

      {/* Credentials — type="text" so username isn't blocked by the
          browser's email-format validation. */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Email atau Username
          </span>
          <input
            type="text"
            inputMode="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Masukkan email atau username"
            className="soft-input mt-1.5 w-full"
            disabled={disabled}
          />
        </label>

        <label className="block">
          <span className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Password
          </span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan password"
            className="soft-input mt-1.5 w-full"
            disabled={disabled}
          />
        </label>

        {error ? (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={disabled}
          className="soft-button-primary inline-flex w-full items-center justify-center gap-2 disabled:opacity-50"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {submitting ? "Lagi masuk…" : "Lanjut"}
        </button>
      </form>

      {/* Forgot password + Sign up. No hardcoded Clerk-portal URL (the
          dev instance domain isn't known here); admin-assisted / OAuth. */}
      <div className="mt-4 flex items-center justify-between text-xs">
        <button
          type="button"
          onClick={() =>
            setError(
              "Lupa password? Login pakai Google/Discord di atas, atau hubungi admin buat reset pak.",
            )
          }
          className="text-[var(--ink-muted)] underline-offset-2 hover:underline"
        >
          Lupa password?
        </button>
        <a
          href={signUpUrl}
          className="font-semibold text-[var(--ink)] underline-offset-2 hover:underline"
        >
          Belum punya akun? Daftar
        </a>
      </div>
    </div>
  );
}
