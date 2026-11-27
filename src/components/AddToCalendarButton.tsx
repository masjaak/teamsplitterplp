// Phase 4a — Add to Calendar button.
//
// Compact button with a popup that offers:
//   1. Open in Google Calendar (new tab, pre-filled)
//   2. Download .ics file (for Apple, Outlook, Samsung, Thunderbird)
//
// No OAuth, no backend — pure URL generation + browser download.

import { useState, useRef, useEffect } from "react";
import { ArrowSquareOut, CalendarPlus, DownloadSimple } from "@phosphor-icons/react/ssr";
import {
  buildGoogleCalendarUrl,
  buildIcsContent,
  downloadIcs,
  type CalendarEvent,
} from "@/lib/calendar";

type Variant = "primary" | "ghost" | "icon";

export function AddToCalendarButton({
  event,
  variant = "ghost",
  className,
  onLogged,
}: {
  event: CalendarEvent | null;
  variant?: Variant;
  className?: string;
  /** Optional callback fired when the user picks a format. Used to
   *  log engagement to Convex (Phase 10). */
  onLogged?: (format: "google" | "ics") => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Close popup on outside click + Escape.
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Hide button entirely when there's no event date — calendar URL
  // would be invalid. Caller can pass null for legacy rooms without
  // matchAt timestamp.
  if (!event) return null;

  const googleUrl = buildGoogleCalendarUrl(event);
  const handleIcs = () => {
    const content = buildIcsContent(event);
    const safeName = event.title.replace(/[^\w]+/g, "-").toLowerCase();
    downloadIcs(`plp-${safeName}.ics`, content);
    onLogged?.("ics");
    setOpen(false);
  };
  const handleGoogle = () => {
    onLogged?.("google");
    setOpen(false);
  };

  const buttonClass = (() => {
    switch (variant) {
      case "primary":
        return "plp-m-btn";
      case "icon":
        return "plp-m-icon-btn";
      case "ghost":
      default:
        return "plp-m-btn plp-m-btn--secondary";
    }
  })();

  return (
    <div ref={wrapRef} className={"relative inline-block " + (className ?? "")}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={buttonClass}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Tambah ke kalender"
      >
        <CalendarPlus size={20} aria-hidden />
        {variant !== "icon" && <span>Tambah ke Kalender</span>}
      </button>
      {open && (
        <div
          role="menu"
          className="plp-m-menu"
        >
          <a
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleGoogle}
            role="menuitem"
            className="plp-m-menu-item"
          >
            <ArrowSquareOut size={20} aria-hidden />
            <span>Google Calendar</span>
          </a>
          <button
            type="button"
            onClick={handleIcs}
            role="menuitem"
            className="plp-m-menu-item"
          >
            <DownloadSimple size={20} aria-hidden />
            <span>Apple / Outlook (.ics)</span>
          </button>
        </div>
      )}
    </div>
  );
}
