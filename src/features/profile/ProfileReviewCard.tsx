import { type FormEvent, useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { extractErrorMessage } from "@/lib/errors";
import { detectSuspiciousUserText, normalizePlainText, validateUsername } from "@/lib/securityText";
import { PUBLIC_REVIEW_ROLE_LABELS, type PublicReviewRoleLabel } from "@/lib/publicReviewRoles";
import { toast } from "sonner";

const REVIEW_ROLE_OPTIONS = PUBLIC_REVIEW_ROLE_LABELS;

export function ProfileReviewCard({
  clerkUserId,
  defaultDisplayName,
  defaultPublicTag,
  avatarUrl,
  submitReview,
}: {
  clerkUserId: string;
  defaultDisplayName: string;
  defaultPublicTag: string;
  avatarUrl?: string;
  submitReview: (args: {
    clerkUserId: string;
    displayName: string;
    publicTag?: string;
    avatarUrl?: string;
    roleLabel: string;
    reviewText: string;
    consentPublic: boolean;
  }) => Promise<{ adminStatus?: string; status?: string }>;
}) {
  const [displayName, setDisplayName] = useState(defaultDisplayName);
  const [roleLabel, setRoleLabel] = useState<PublicReviewRoleLabel>("MEMBER PLP");
  const [reviewText, setReviewText] = useState("");
  const [consentPublic, setConsentPublic] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const publicTag = normalizePublicTagForSubmit(defaultPublicTag);
  const displayNameSuspicious = detectSuspiciousUserText(displayName).suspicious;
  const reviewTextSuspicious = detectSuspiciousUserText(reviewText).suspicious;
  const hasUnsafeInput = displayNameSuspicious || reviewTextSuspicious;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (hasUnsafeInput) {
      toast.error(
        "Input mengandung karakter yang tidak diizinkan. Tulis review sebagai teks biasa.",
      );
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitReview({
        clerkUserId,
        displayName,
        ...(publicTag ? { publicTag } : {}),
        avatarUrl,
        roleLabel,
        reviewText,
        consentPublic,
      });
      setReviewText("");
      setConsentPublic(false);
      toast.success(
        result.adminStatus === "security_flagged"
          ? "Review masuk queue security review admin."
          : "Review terkirim dan masuk queue approval admin.",
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal kirim review."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="soft-card mt-5 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ink)]/8 text-[var(--ink)]">
          <MessageCircle className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="eyebrow">Review Publik</p>
          <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Review untuk Pak Login Pak</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
            Review yang disetujui bisa tampil di landing page. Email, nomor HP, dan ID MLBB tidak
            ikut disimpan di review.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <label className="block">
          <span className="text-[12px] font-semibold text-[var(--ink-muted)]">Display name</span>
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={40}
            className="soft-input mt-1 min-h-11 text-sm"
            aria-invalid={displayNameSuspicious}
            required
          />
          {displayNameSuspicious ? (
            <span className="mt-1 block text-xs font-semibold text-rose-700">
              Input mengandung karakter yang tidak diizinkan. Tulis nama sebagai teks biasa.
            </span>
          ) : null}
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-[var(--ink-muted)]">Role label</span>
          <Select
            value={roleLabel}
            onValueChange={(value) => setRoleLabel(value as PublicReviewRoleLabel)}
          >
            <SelectTrigger className="mt-1 min-h-11 rounded-[16px] border-[var(--line-strong)] bg-[var(--surface-frame)] px-3 text-sm font-semibold text-[var(--ink)] shadow-none focus:ring-2 focus:ring-[var(--ink)]/15">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="z-[80] rounded-[18px] border-[var(--line-strong)] bg-[var(--surface)] p-1.5 text-[var(--ink)] shadow-[0_18px_45px_rgba(15,23,42,0.16)]">
              {REVIEW_ROLE_OPTIONS.map((option) => (
                <SelectItem
                  key={option}
                  value={option}
                  className="min-h-10 rounded-xl py-2 pl-3 pr-9 text-sm font-semibold leading-5 text-[var(--ink-secondary)] focus:bg-[var(--surface-frame)] focus:text-[var(--ink)] data-[state=checked]:bg-[var(--ink)]/8 data-[state=checked]:text-[var(--ink)]"
                >
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-[var(--ink-muted)]">Review</span>
          <textarea
            value={reviewText}
            onChange={(event) => setReviewText(event.target.value)}
            maxLength={240}
            rows={4}
            className="soft-input mt-1 min-h-28 resize-none text-sm leading-relaxed"
            placeholder="Tulis singkat aja pak..."
            aria-invalid={reviewTextSuspicious}
            required
          />
          <span className="mt-1 block text-right text-[11px] font-medium text-[var(--ink-muted)]">
            {reviewText.length}/240
          </span>
          {reviewTextSuspicious ? (
            <span className="mt-1 block text-xs font-semibold text-rose-700">
              Input mengandung karakter yang tidak diizinkan. Tulis review sebagai teks biasa.
            </span>
          ) : null}
        </label>

        <label className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-3.5">
          <input
            type="checkbox"
            checked={consentPublic}
            onChange={(event) => setConsentPublic(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-[var(--line)] accent-[var(--action)]"
            required
          />
          <span className="text-xs leading-relaxed text-[var(--ink-secondary)]">
            Saya setuju review ini tampil di landing page PLP.
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting || hasUnsafeInput}
          className="soft-button-primary inline-flex w-full items-center justify-center gap-2 disabled:opacity-60"
        >
          <Send className="h-4 w-4" />
          {submitting ? "Mengirim..." : "Kirim Review"}
        </button>
      </form>
    </section>
  );
}

function normalizePublicTagForSubmit(value: string): string | undefined {
  const plain = normalizePlainText(value, 24);
  const username = plain.startsWith("@") ? plain.slice(1) : plain;
  const valid = validateUsername(username);
  return valid.ok ? valid.value : undefined;
}
