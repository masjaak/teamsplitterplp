// AppSelect — shared styled wrapper around a native <select>.
//
// Why native: keyboard / accessibility / mobile native picker all
// just work. We only style the visible trigger to match the soft
// off-white card system.
//
// Why a wrapper: every admin / product control that needs a
// dropdown must use this so we don't drift back into raw OS chrome.
// See HANDOFF_CURRENT.md ("Do not use raw default <select> UI...").
//
// API mirrors a plain <select> as much as possible — no heavy
// dropdown library. If a callsite needs richer behavior (typeahead,
// search, multi-select) it should reach for a different component
// rather than retrofit this one.

import type { SelectHTMLAttributes } from "react";

type AppSelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "size"
> & {
  /**
   * Visual size. 'sm' fits inline next to other compact controls
   * (admin player rows). 'md' is the default for full-width admin
   * fields.
   */
  size?: "sm" | "md";
  /**
   * Tints the trigger destructive-red. Useful for excluded-status
   * reads (Batal / No-show / Invalid).
   */
  tone?: "default" | "destructive";
};

const SIZE = {
  sm: { padX: "px-2.5", padY: "py-1", text: "text-xs" },
  md: { padX: "px-3", padY: "py-1.5", text: "text-sm" },
} as const;

export function AppSelect({
  size = "sm",
  tone = "default",
  className = "",
  disabled,
  children,
  ...rest
}: AppSelectProps) {
  const s = SIZE[size];
  const toneClass =
    tone === "destructive" ? "text-destructive" : "text-[var(--ink)]";
  return (
    <div className={`relative inline-block ${className}`}>
      <select
        {...rest}
        disabled={disabled}
        className={[
          // Reset native chrome (where supported) so the visible
          // trigger matches the rest of the UI. Safari + most
          // mobiles still draw their native picker UI on focus,
          // which is exactly what we want for accessibility.
          "appearance-none",
          "rounded-full border bg-[var(--surface)]",
          "border-[var(--line-strong)]",
          // Spacing — extra right padding for the chevron we draw.
          s.padX,
          "pr-7",
          s.padY,
          s.text,
          "font-semibold",
          toneClass,
          "transition-colors",
          "hover:bg-[var(--surface-frame)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink-muted)]/40 focus-visible:ring-offset-1",
          "disabled:cursor-not-allowed disabled:opacity-60",
        ].join(" ")}
      >
        {children}
      </select>
      {/* Chevron — drawn into the right padding. pointer-events-none
       * so clicks pass through to the underlying <select>. */}
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-y-0 right-2 flex items-center text-[var(--ink-muted)] ${
          size === "sm" ? "text-[10px]" : "text-xs"
        }`}
      >
        ▾
      </span>
    </div>
  );
}
