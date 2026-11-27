import { type FormEvent, useState } from "react";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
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
  const [open, setOpen] = useState(false);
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
    // Pen aEMNq "Community review entry": collapsed until the member asks to write.
    <section className="plp-m-section">
      <h2 className="plp-m-section-title">Cerita untuk PLP</h2>
      <p className="plp-m-body-secondary">Review yang disetujui bisa tampil di landing page.</p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed"
          aria-expanded={false}
        >
          Tulis review
        </button>
      ) : null}
      {open ? (
        // Pen pH0Fp (1440) / Yi6m8 (390) "Review form": field groups, 0/240 counter,
        // consent checkbox, privacy note, primary "Kirim review".
        <form onSubmit={handleSubmit} className="plp-m-review-form">
          <div className="plp-m-field-group">
            <label htmlFor="review-display-name" className="plp-m-field-label">
              Display name
            </label>
            <input
              id="review-display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={40}
              className="soft-input"
              aria-invalid={displayNameSuspicious}
              required
            />
            {displayNameSuspicious ? (
              <p className="plp-m-field-error">
                Input mengandung karakter yang tidak diizinkan. Tulis nama sebagai teks biasa.
              </p>
            ) : null}
          </div>

          <div className="plp-m-field-group">
            <label htmlFor="review-role" className="plp-m-field-label">
              Role label
            </label>
            <SoftSelect
              id="review-role"
              value={roleLabel}
              onValueChange={(value) => setRoleLabel(value as PublicReviewRoleLabel)}
            >
              {REVIEW_ROLE_OPTIONS.map((option) => (
                <SoftSelectItem key={option} value={option}>
                  {option}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </div>

          <div className="plp-m-field-group">
            <label htmlFor="review-text" className="plp-m-field-label">
              Review
            </label>
            <textarea
              id="review-text"
              value={reviewText}
              onChange={(event) => setReviewText(event.target.value)}
              maxLength={240}
              rows={4}
              className="soft-input resize-none"
              placeholder="Tulis singkat aja pak..."
              aria-invalid={reviewTextSuspicious}
              aria-describedby="review-count"
              required
            />
            <p id="review-count" className="plp-m-field-hint">
              {reviewText.length}/240
            </p>
            {reviewTextSuspicious ? (
              <p className="plp-m-field-error">
                Input mengandung karakter yang tidak diizinkan. Tulis review sebagai teks biasa.
              </p>
            ) : null}
          </div>

          <label className="plp-m-check">
            <input
              type="checkbox"
              checked={consentPublic}
              onChange={(event) => setConsentPublic(event.target.checked)}
              required
            />
            <span>Saya setuju review ini tampil di landing page PLP.</span>
          </label>
          <p className="plp-m-field-hint">
            Email, nomor HP, dan ID MLBB tidak ikut disimpan di review.
          </p>

          <button
            type="submit"
            disabled={submitting || hasUnsafeInput}
            aria-busy={submitting || undefined}
            className="plp-m-btn plp-m-status-action"
          >
            {submitting ? "Mengirim..." : "Kirim review"}
          </button>
        </form>
      ) : null}
    </section>
  );
}

function normalizePublicTagForSubmit(value: string): string | undefined {
  const plain = normalizePlainText(value, 24);
  const username = plain.startsWith("@") ? plain.slice(1) : plain;
  const valid = validateUsername(username);
  return valid.ok ? valid.value : undefined;
}
