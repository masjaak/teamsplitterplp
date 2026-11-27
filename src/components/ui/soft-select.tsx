// SoftSelect — a Radix-Select-backed dropdown styled to match the
// soft-card / page-frame design system used across the app.
//
// Why not the existing `src/components/ui/select.tsx`? That one is the
// shadcn template and uses Tailwind theme tokens (bg-background,
// border-input) that don't line up with our --surface / --line / --ink
// tokens. SoftSelect is the canonical custom select for this project.
//
// API:
//   <SoftSelect value={x} onValueChange={setX} placeholder="Pilih …">
//     <SoftSelectItem value="A">A</SoftSelectItem>
//     <SoftSelectItem value="B">B</SoftSelectItem>
//   </SoftSelect>
//
// Notes:
//   - Radix Select disallows item value="" (runtime error). The empty /
//     "no selection" state is shown via the `placeholder` prop on the
//     Root's value display. To pass an unselected state from your form,
//     pass value={state || undefined} or simply value={state} — Radix
//     will render the placeholder when the value doesn't match any item.
//   - Trigger reuses .soft-input so spacing / radius / focus ring match
//     every other input.
//   - Panel uses --surface + .soft-card-style shadow language.

import * as React from "react";
import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { CaretDown } from "@phosphor-icons/react/ssr";

function cn(...c: Array<string | undefined | false | null>): string {
  return c.filter(Boolean).join(" ");
}

export type SoftSelectProps = {
  id?: string;
  value?: string;
  onValueChange?: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  triggerClassName?: string;
  contentClassName?: string;
  /** Where the trigger renders relative to the root viewport. */
  align?: "start" | "center" | "end";
  /**
   * Compact variant for inline rows (admin player tables, action
   * cells). Smaller padding, smaller font; same Radix popover for
   * the open menu.
   */
  size?: "sm" | "md";
  /**
   * Tints the trigger destructive-red. Used for excluded statuses
   * (Batal / No-show / Invalid).
   */
  tone?: "default" | "destructive";
  children: React.ReactNode;
};

export function SoftSelect({
  id,
  value,
  onValueChange,
  placeholder,
  disabled,
  className,
  ariaLabel,
  triggerClassName,
  contentClassName,
  align = "start",
  size = "md",
  tone = "default",
  children,
}: SoftSelectProps) {
  const triggerSize =
    size === "sm"
      ? "h-8 rounded-full border border-[color:var(--line-strong)] bg-[var(--surface)] px-3 text-xs font-semibold"
      : "soft-input";
  const triggerTone = tone === "destructive" ? "text-destructive" : "text-[var(--ink)]";
  return (
    <Select.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <Select.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          "flex items-center justify-between gap-2",
          triggerSize,
          triggerTone,
          // Radix sets data-state="open" on the trigger; reflect that in
          // the focus ring so it persists while the panel is open.
          "data-[state=open]:border-[color:var(--action)]",
          "data-[state=open]:shadow-[0_0_0_3px_rgba(30,36,48,0.1)]",
          "disabled:cursor-not-allowed disabled:opacity-60",
          triggerClassName,
          className,
        )}
      >
        <Select.Value placeholder={placeholder} />
        <Select.Icon className="plp-select-icon">
          <ChevronDown
            className={cn(
              "plp-select-icon-legacy shrink-0 text-[var(--ink-muted)] transition-transform data-[state=open]:rotate-180",
              size === "sm" ? "size-3.5" : "size-4",
            )}
            aria-hidden
          />
          {/* Member pages swap in the Phosphor caret via scoped CSS; hidden everywhere else. */}
          <CaretDown display="none" size={16} className="plp-select-icon-member" aria-hidden />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={6}
          align={align}
          className={cn(
            "z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-2xl border bg-[var(--surface)] p-1",
            "border-[color:var(--line)]",
            "shadow-[0_18px_40px_rgba(15,23,42,0.12),0_2px_6px_rgba(15,23,42,0.06)]",
            // Subtle entry animation matching the rest of the system.
            "data-[state=open]:animate-in data-[state=closed]:animate-out",
            "data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0",
            "data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95",
            contentClassName,
          )}
        >
          <Select.Viewport className="max-h-[min(60dvh,320px)] overflow-y-auto">
            {children}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

export const SoftSelectItem = React.forwardRef<
  React.ElementRef<typeof Select.Item>,
  React.ComponentPropsWithoutRef<typeof Select.Item>
>(({ className, children, ...props }, ref) => (
  <Select.Item
    ref={ref}
    className={cn(
      "relative flex cursor-pointer select-none items-center rounded-lg px-3 py-2 pr-9 text-sm outline-none",
      "text-[color:var(--ink)] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
      "data-[highlighted]:bg-[color:var(--surface-frame)]",
      "data-[state=checked]:font-semibold",
      className,
    )}
    {...props}
  >
    <Select.ItemText>{children}</Select.ItemText>
    <Select.ItemIndicator className="absolute right-3 flex items-center">
      <Check className="size-4" />
    </Select.ItemIndicator>
  </Select.Item>
));
SoftSelectItem.displayName = "SoftSelectItem";

export const SoftSelectSeparator = React.forwardRef<
  React.ElementRef<typeof Select.Separator>,
  React.ComponentPropsWithoutRef<typeof Select.Separator>
>(({ className, ...props }, ref) => (
  <Select.Separator
    ref={ref}
    className={cn("my-1 h-px bg-[color:var(--line)]", className)}
    {...props}
  />
));
SoftSelectSeparator.displayName = "SoftSelectSeparator";
