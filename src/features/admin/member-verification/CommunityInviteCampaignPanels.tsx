import type { Campaign, CampaignDetail } from "./CommunityInviteTypes";
import { deriveInviteStatus } from "./communityInviteState";

export function CampaignList({
  campaigns,
  onCancel,
  onSelect,
}: {
  campaigns: Campaign[] | undefined;
  onCancel: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  if (campaigns === undefined) return <p className="text-sm text-[var(--ink-muted)]">Memuat campaign…</p>;
  if (campaigns.length === 0) return <p className="text-sm text-[var(--ink-muted)]">Belum ada invite campaign.</p>;
  return (
    <div className="space-y-3">
      {campaigns.map((campaign) => (
        <article key={campaign.campaignId} className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-bold text-[var(--ink)]">{campaign.title}</h3>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                {campaign.status} · Inbox {(campaign.inboxCreatedCount ?? 0) + (campaign.inboxIdempotentCount ?? 0)}/{campaign.snapshotRecipientCount} · Dilewati {campaign.skippedCount}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">{campaign.maskedInviteUrl}</p>
            </div>
            {["draft", "ready", "queued", "sending"].includes(campaign.status) ? (
              <button type="button" onClick={() => onCancel(campaign.campaignId)} className="soft-button-secondary min-h-11 text-xs">
                Batalkan
              </button>
            ) : null}
            <button type="button" onClick={() => onSelect(campaign.campaignId)} className="soft-button-secondary min-h-11 text-xs">
              Lihat Detail
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}

export function CampaignDetailPanel({ detail, onCancel }: { detail: CampaignDetail; onCancel: (id: string) => void }) {
  const { campaign, summary } = detail;
  return (
    <section className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-[var(--ink)]">{campaign.title}</h3>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">{campaign.status} · {campaign.maskedInviteUrl}</p>
        </div>
        {["draft", "ready", "queued", "sending"].includes(campaign.status) ? (
          <button type="button" onClick={() => onCancel(campaign.campaignId)} className="soft-button-secondary min-h-11 text-xs">
            Batalkan Campaign
          </button>
        ) : null}
      </div>
      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Summary label="Terpilih" value={summary.selected ?? campaign.snapshotRecipientCount} />
        <Summary label="Memenuhi syarat" value={summary.eligible ?? 0} />
        <Summary label="Inbox total" value={summary.inboxDelivered ?? summary.inboxCreated + (summary.inboxIdempotent ?? 0)} />
        <Summary label="Inbox baru" value={summary.inboxCreated} />
        <Summary label="Inbox idempotent" value={summary.inboxIdempotent ?? 0} />
        <Summary label="Target push" value={summary.pushTargets ?? 0} />
        <Summary label="Push terkirim" value={summary.pushSent} />
        <Summary label="Tanpa push" value={summary.noSubscription} />
        <Summary label="Push gagal" value={summary.pushFailed} />
        <Summary label="Sudah join" value={summary.alreadyJoined ?? 0} />
        <Summary label="Pernah diundang" value={summary.alreadyInvited ?? 0} />
        <Summary label="Invalid/eksklusi" value={summary.invalid ?? 0} />
        <Summary label="Dibuka" value={summary.opened} />
        <Summary label="Link dibuka" value={summary.clicked} />
        <Summary label="Dilewati" value={summary.skipped} />
        <Summary label="Total snapshot" value={campaign.snapshotRecipientCount} />
      </div>
      <p className="mt-3 text-xs text-[var(--ink-muted)]" aria-live="polite">
        {summary.countsReconciled === false
          ? "Perhitungan campaign belum lengkap; periksa detail penerima."
          : "Inbox adalah sumber delivery. Push dihitung terpisah berdasarkan perangkat aktif."}
      </p>
      <div className="mt-4 space-y-2">
        {detail.recipients.page.map((recipient) => (
          <div key={recipient.recipientId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface)] px-3 py-2 text-sm">
            <span className="font-medium text-[var(--ink)]">{recipient.displayName}</span>
            <span className="text-[var(--ink-secondary)]">
              {deriveInviteStatus({
                inboxCreatedAt: recipient.inboxCreatedAt,
                pushStatus: recipient.pushStatus,
                openedAt: recipient.openedAt,
                ctaClickedAt: recipient.ctaClickedAt,
                skippedAt: recipient.skippedAt,
              })}
              {recipient.skipReason ? ` · ${recipient.skipReason}` : ""}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-[var(--ink-muted)]">Audit: {detail.audit.map((row) => row.action).join(" · ") || "Belum ada"}</p>
    </section>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return <p className="rounded-lg bg-[var(--surface)] px-3 py-2 text-[var(--ink-secondary)]">{label}: <strong className="text-[var(--ink)]">{value}</strong></p>;
}

export function CancelConfirmation({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="cancel-campaign-title" className="w-full max-w-md rounded-2xl bg-[var(--surface)] p-5 shadow-xl">
        <h2 id="cancel-campaign-title" className="text-lg font-bold text-[var(--ink)]">Batalkan campaign?</h2>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">Inbox yang sudah dibuat tetap tersimpan, tetapi link dan batch baru akan dinonaktifkan.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={onCancel} className="soft-button-secondary min-h-11">Kembali</button>
          <button type="button" onClick={onConfirm} className="soft-button-primary min-h-11">Batalkan Campaign</button>
        </div>
      </section>
    </div>
  );
}
