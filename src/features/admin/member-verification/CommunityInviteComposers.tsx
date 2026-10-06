import type { ReactNode } from "react";
import type { Preview, ReviewPreview } from "./CommunityInviteTypes";
import { canConfirmCommunityInvitePreview, formatCommunityInvitePreviewMessage, type InviteComposerState } from "./communityInviteState";

export function Composer({
  form,
  state,
  preview,
  typedConfirmation,
  onChange,
  onClose,
  onPreview,
  onConfirm,
  onSend,
  onTypedConfirmation,
}: {
  form: {
    campaignTitle: string;
    notificationTitle: string;
    body: string;
    inviteUrl: string;
    expiresAtWib: string;
    includePreviouslyInvited: boolean;
  };
  state: InviteComposerState;
  preview: Preview | null;
  typedConfirmation: string;
  onChange: (patch: Partial<typeof form>) => void;
  onClose: () => void;
  onPreview: () => void;
  onConfirm: () => void;
  onSend: () => void;
  onTypedConfirmation: (value: string) => void;
}) {
  const confirming = state === "confirming";
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 p-3 sm:items-center sm:justify-center" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="community-invite-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="community-invite-title" className="text-lg font-bold text-[var(--ink)]">
              Kirim Undangan Grup
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Semua penerima yang memenuhi syarat menerima Inbox. Push hanya untuk perangkat aktif.
            </p>
          </div>
          <button type="button" onClick={onClose} className="soft-button-secondary min-h-11 text-xs">
            Tutup
          </button>
        </div>

        {!preview ? (
          <div className="mt-5 grid gap-3">
            <Field label="Campaign Title">
              <input value={form.campaignTitle} onChange={(event) => onChange({ campaignTitle: event.target.value })} />
            </Field>
            <Field label="Inbox Title">
              <input value={form.notificationTitle} onChange={(event) => onChange({ notificationTitle: event.target.value })} />
            </Field>
            <Field label="Inbox Message">
              <textarea value={form.body} onChange={(event) => onChange({ body: event.target.value })} rows={4} />
            </Field>
            <Field label="WhatsApp Group Invite Link">
              <input
                value={form.inviteUrl}
                onChange={(event) => onChange({ inviteUrl: event.target.value })}
                placeholder="https://chat.whatsapp.com/..."
              />
            </Field>
            <Field label="Kedaluwarsa (WIB, opsional)">
              <input
                type="datetime-local"
                value={form.expiresAtWib}
                onChange={(event) => onChange({ expiresAtWib: event.target.value })}
              />
            </Field>
            <label className="inline-flex min-h-11 items-center gap-2 text-sm text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={form.includePreviouslyInvited}
                onChange={(event) => onChange({ includePreviouslyInvited: event.target.checked })}
              />
              Kirim ulang ke user yang pernah diundang tetapi belum join
            </label>
            <button type="button" onClick={onPreview} className="soft-button-primary min-h-11">
              Lihat Preview
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="grid gap-2 rounded-xl bg-[var(--surface-frame)] p-4 text-sm sm:grid-cols-2">
              <p>Penerima terpilih: <strong>{preview.selectedRows}</strong></p>
              <p>Memenuhi syarat: <strong>{preview.eligibleRecipients}</strong></p>
              <p>Push aktif: <strong>{preview.activePushRecipients}</strong></p>
              <p>Tanpa push: <strong>{preview.withoutPushRecipients}</strong></p>
              <p>Dilewati: <strong>{preview.skippedRecipients}</strong></p>
              <p>Mode: <strong>{preview.gateMode}</strong></p>
              <p>Policy: <strong>{preview.recipientPolicy}</strong></p>
              <p>Maksimum: <strong>{preview.maximumRecipients}</strong></p>
              <p className="sm:col-span-2">Link: <strong>{preview.maskedInviteUrl}</strong></p>
            </div>
            <div className="rounded-xl border border-[var(--line)] p-4 text-sm">
              <p className="font-semibold text-[var(--ink)]">Preview Inbox</p>
              <p className="mt-1 font-medium text-[var(--ink)]">{preview.inboxPreview.title}</p>
              <p className="mt-1 text-[var(--ink-secondary)]">{preview.inboxPreview.body}</p>
              <p className="mt-3 text-xs text-[var(--ink-muted)]">Push: {preview.pushPreview}</p>
            </div>
            <p
              className={`rounded-lg p-3 text-sm ${
                preview.gate.allowed ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"
              }`}
            >
              {formatCommunityInvitePreviewMessage(preview)}
            </p>
            {!confirming ? (
              <button
                type="button"
                disabled={!canConfirmCommunityInvitePreview(preview.gate)}
                onClick={onConfirm}
                className="soft-button-primary min-h-11 disabled:opacity-50"
              >
                Lanjutkan Konfirmasi
              </button>
            ) : (
              <div className="rounded-xl border border-[var(--line)] p-4">
                <p className="font-semibold text-[var(--ink)]">
                  Kirim undangan ke {preview.eligibleRecipients} calon member?
                </p>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Pesan disimpan di Inbox setiap penerima. User dengan push aktif juga menerima push notification.
                </p>
                {preview.eligibleRecipients > 100 ? (
                  <Field label="Ketik KIRIM UNDANGAN untuk melanjutkan">
                    <input value={typedConfirmation} onChange={(event) => onTypedConfirmation(event.target.value)} />
                  </Field>
                ) : null}
                <button
                  type="button"
                  disabled={!preview.gate.allowed}
                  onClick={onSend}
                  className="soft-button-primary mt-4 min-h-11 disabled:opacity-50"
                >
                  {`Kirim ${preview.eligibleRecipients} Undangan`}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export function ReviewComposer({
  form,
  preview,
  confirming,
  submitting,
  onChange,
  onClose,
  onPreview,
  onConfirm,
  onSend,
}: {
  form: {
    title: string;
    message: string;
    actionType: "open_inbox" | "open_profile";
  };
  preview: ReviewPreview | null;
  confirming: boolean;
  submitting: boolean;
  onChange: (patch: Partial<typeof form>) => void;
  onClose: () => void;
  onPreview: () => void;
  onConfirm: () => void;
  onSend: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 p-3 sm:items-center sm:justify-center" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-notification-title"
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="review-notification-title" className="text-lg font-bold text-[var(--ink)]">
              Kirim Notifikasi Needs Review
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Inbox selalu dibuat. Push hanya dikirim ke perangkat aktif.
            </p>
          </div>
          <button type="button" onClick={onClose} className="soft-button-secondary min-h-11 text-xs">
            Tutup
          </button>
        </div>

        {!preview ? (
          <div className="mt-5 grid gap-3">
            <Field label="Judul Notifikasi">
              <input
                value={form.title}
                maxLength={100}
                onChange={(event) => onChange({ title: event.target.value })}
              />
            </Field>
            <Field label="Pesan Notifikasi">
              <textarea
                value={form.message}
                maxLength={2000}
                rows={5}
                onChange={(event) => onChange({ message: event.target.value })}
              />
            </Field>
            <Field label="Tujuan Aman">
              <select
                value={form.actionType}
                onChange={(event) =>
                  onChange({ actionType: event.target.value as "open_inbox" | "open_profile" })
                }
                className="min-h-11 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3"
              >
                <option value="open_profile">Profile</option>
                <option value="open_inbox">Inbox</option>
              </select>
            </Field>
            <button type="button" onClick={onPreview} className="soft-button-primary min-h-11">
              Lihat Preview
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="grid gap-2 rounded-xl bg-[var(--surface-frame)] p-4 text-sm sm:grid-cols-2">
              <p>Dipilih: <strong>{preview.selectedCount}</strong></p>
              <p>Memenuhi syarat: <strong>{preview.eligibleCount}</strong></p>
              <p>Dilewati: <strong>{preview.skippedCount}</strong></p>
              <p>Push aktif: <strong>{preview.activePushRecipients}</strong></p>
              <p>Tanpa push: <strong>{preview.withoutPushRecipients}</strong></p>
            </div>
            <div className="rounded-xl border border-[var(--line)] p-4 text-sm">
              <p className="font-semibold text-[var(--ink)]">{form.title}</p>
              <p className="mt-1 text-[var(--ink-secondary)]">{form.message}</p>
            </div>
            {!preview.allowed ? (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                {preview.blockedReason}
              </p>
            ) : !confirming ? (
              <button type="button" onClick={onConfirm} className="soft-button-primary min-h-11">
                Lanjutkan Konfirmasi
              </button>
            ) : (
              <div className="rounded-xl border border-[var(--line)] p-4">
                <p className="font-semibold text-[var(--ink)]">
                  Kirim {preview.eligibleCount} notifikasi ke Inbox?
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onSend}
                  className="soft-button-primary mt-4 min-h-11 disabled:opacity-50"
                >
                  {submitting ? "Mengirim…" : `Kirim ${preview.eligibleCount} Notifikasi`}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm font-semibold text-[var(--ink)]">
      {label}
      <span className="[&>input]:min-h-11 [&>input]:w-full [&>input]:rounded-lg [&>input]:border [&>input]:border-[var(--line)] [&>input]:bg-[var(--surface)] [&>input]:px-3 [&>textarea]:w-full [&>textarea]:rounded-lg [&>textarea]:border [&>textarea]:border-[var(--line)] [&>textarea]:bg-[var(--surface)] [&>textarea]:p-3">
        {children}
      </span>
    </label>
  );
}
