import { useBlocker } from "@tanstack/react-router";
import { useEffect } from "react";

// Pen zjcXW "Dialog / Unsaved changes" (b7u1L / kPHzS). Opens for in-app
// navigation away from a dirty edit (router blocker), for "Batal edit" /
// "Kembali ke Passport" (leaveRequested), and arms the browser's own
// beforeunload prompt for reloads and tab closes.
export function UnsavedChangesDialog({
  dirty,
  leaveRequested,
  onStay,
  onLeave,
}: {
  dirty: boolean;
  leaveRequested: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });
  const open = blocker.status === "blocked" || leaveRequested;
  const stay = () => {
    blocker.reset?.();
    onStay();
  };
  const leave = () => {
    if (blocker.status === "blocked") blocker.proceed();
    else onLeave();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && stay();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!open) return null;
  return (
    <>
      <button
        type="button"
        aria-label="Lanjut edit"
        tabIndex={-1}
        onClick={stay}
        className="plp-m-scrim"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="unsaved-title"
        aria-describedby="unsaved-desc"
        className="plp-m-dialog plp-m-dialog--compact"
      >
        <h2 id="unsaved-title" className="plp-m-section-title">
          Buang perubahan profil?
        </h2>
        <p id="unsaved-desc" className="plp-m-body-secondary">
          Perubahan yang belum disimpan akan hilang. Kamu bisa kembali untuk melanjutkan edit.
        </p>
        <div className="plp-m-dialog-actions">
          <button type="button" autoFocus onClick={stay} className="plp-m-btn plp-m-btn--secondary">
            Lanjut edit
          </button>
          <button type="button" onClick={leave} className="plp-m-btn plp-m-btn--danger">
            Buang perubahan
          </button>
        </div>
      </div>
    </>
  );
}
