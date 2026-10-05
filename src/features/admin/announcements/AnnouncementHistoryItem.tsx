import { useEffect, useState } from "react";
import { useConvex, useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import {
  getDeliveryReason,
  getProfileDeliveryStatusLabel,
  groupAnnouncementDeliveries,
  resolveDeliveryDetailState,
} from "@/lib/announcement-delivery-display";
import type { Announcement, DeliveryRow } from "./types";

// One history row owns its lazy, locally retryable delivery report.
export function AnnouncementHistoryItem({
  a,
  adminToken,
}: {
  a: Announcement;
  adminToken: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deliveries, setDeliveries] = useState<DeliveryRow[] | undefined>();
  const [deliveryError, setDeliveryError] = useState(false);
  const [deliveryRetry, setDeliveryRetry] = useState(0);
  const convex = useConvex();
  const deleteAnnouncement = useMutation(anyApi.push.deleteAnnouncement);
  useEffect(() => {
    if (!expanded || !adminToken) return;
    let active = true;
    setDeliveries(undefined);
    setDeliveryError(false);
    convex
      .query(anyApi.push.listDeliveriesForAnnouncement, {
        adminToken,
        announcementId: a._id,
      })
      .then((rows) => {
        if (active) setDeliveries(rows as DeliveryRow[]);
      })
      .catch(() => {
        if (active) setDeliveryError(true);
      });
    return () => {
      active = false;
    };
  }, [a._id, adminToken, convex, deliveryRetry, expanded]);

  const handleDelete = async () => {
    if (!adminToken || deleting) return;
    if (
      !confirm(
        `Hapus announcement "${a.title}" dari history? Notif yang udah terkirim ke device gak bisa ditarik balik — ini cuma hapus catatannya.`,
      )
    )
      return;
    setDeleting(true);
    try {
      await deleteAnnouncement({ adminToken, announcementId: a._id });
      toast.success("Announcement dihapus dari history.");
      // Reactive query refreshes the list automatically.
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal hapus announcement."));
      setDeleting(false);
    }
  };

  return (
    <li className="p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="truncate text-sm font-bold text-[var(--ink)]">{a.title}</p>
        <div className="flex shrink-0 items-center gap-2">
          <p className="text-[10px] text-[var(--ink-muted)]">
            {new Date(a.sentAt).toLocaleString("id-ID", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting || !adminToken}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-red-500/10 hover:text-red-700 disabled:opacity-40"
            aria-label={`Hapus announcement ${a.title}`}
            title="Hapus dari history"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-[var(--ink-secondary)]">{a.body}</p>
      {a.link && <p className="mt-1 truncate text-[11px] text-[var(--ink-muted)]">→ {a.link}</p>}
      {a.imageUrl && (
        <a
          href={a.imageUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex truncate text-[11px] text-[var(--ink-muted)] underline-offset-2 hover:underline"
        >
          🖼 Lihat gambar
        </a>
      )}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <p className="text-[11px] leading-5">
          <span className="text-[var(--ink-muted)]">
            Inbox {a.inboxRecipientCount ?? a.recipientCount} · push-ready{" "}
            {a.pushReadyMemberCount ?? "—"} · attempt {a.deviceAttemptCount ?? "—"}
          </span>
          <br />
          <span className="text-emerald-700">✓ {a.successCount}</span>
          {a.failureCount > 0 && <span className="ml-2 text-red-700">✗ {a.failureCount}</span>}
          <span className="ml-2 text-[var(--ink-muted)]">
            no-sub {a.profilesWithoutSubscription ?? "—"} · invalid {a.invalidEndpointCount ?? "—"}{" "}
            · transient {a.temporaryFailureCount ?? "—"} · retry {a.retryCount ?? "—"} ·{" "}
            {a.operationState ?? "legacy"}
          </span>
        </p>
        {!a.legacyDeliveryDetails || (a.deviceAttemptCount ?? 0) > 0 || a.failureCount > 0 ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[10px] font-bold text-[var(--ink)] hover:bg-[var(--surface-frame)]"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3 w-3" /> Tutup
              </>
            ) : (
              <>
                <ChevronDown className="h-3 w-3" /> Detail device
              </>
            )}
          </button>
        ) : null}
      </div>

      {expanded && (
        <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2">
          {(() => {
            if (deliveryError) {
              return (
                <div className="flex items-center justify-between gap-2 p-2 text-xs text-red-700">
                  <span>Detail pengiriman gagal dimuat.</span>
                  <button
                    type="button"
                    className="font-bold underline"
                    onClick={() => setDeliveryRetry((value) => value + 1)}
                  >
                    Coba lagi
                  </button>
                </div>
              );
            }
            const state = resolveDeliveryDetailState({
              deliveriesLoaded: deliveries !== undefined,
              rowCount: deliveries?.length ?? 0,
              failureCount: a.failureCount ?? 0,
              legacyDeliveryDetails: a.legacyDeliveryDetails,
              expectedDeviceAttempts: a.deviceAttemptCount,
            });
            if (state.kind === "loading") {
              return (
                <p className="p-2 text-xs text-[var(--ink-muted)]">Memuat detail pengiriman…</p>
              );
            }
            if (
              state.kind === "legacy" ||
              state.kind === "none" ||
              state.kind === "recording-error"
            ) {
              return <p className="p-2 text-xs text-[var(--ink-muted)]">{state.message}</p>;
            }
            const profiles = groupAnnouncementDeliveries(deliveries ?? []);
            return (
              <ul className="divide-y divide-[var(--line)]">
                {profiles.map((profile) => (
                  <li key={profile.profileKey} className="break-words px-2 py-2 text-[11px]">
                    <p className="font-bold text-[var(--ink)]">
                      {profile.memberName || "Unknown member/device"}
                    </p>
                    <p className="text-[var(--ink-muted)]">
                      {getProfileDeliveryStatusLabel(profile.status)} · {profile.activeDeviceCount}{" "}
                      device · {profile.acceptedCount} accepted · {profile.failedCount} gagal
                    </p>
                    <ul className="mt-1 space-y-1 border-l border-[var(--line)] pl-2">
                      {profile.devices.map((d) => (
                        <li key={d._id}>
                          <span className="font-medium">
                            {d.deviceLabel || "Tanpa device aktif"}
                          </span>
                          {" · "}
                          {d.resultCategory} · {getDeliveryReason(d)}
                          {d.retryCount > 0 ? ` · retry ${d.retryCount}` : ""}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            );
          })()}
        </div>
      )}
    </li>
  );
}
