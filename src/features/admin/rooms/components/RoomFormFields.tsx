import type { ReactNode } from "react";
import { Switch } from "@/components/ui/switch";

const TEAM_JOIN_ON_COPY = "Member dapat memilih Ikut Solo atau Bareng Teman saat mendaftar.";
const TEAM_JOIN_OFF_COPY = "Member hanya dapat mendaftar melalui Ikut Solo.";

export function TeamJoinToggleField({
  id,
  checked,
  onCheckedChange,
  disabled,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label="Izinkan Join Bareng Teman / Team"
      />
      <label htmlFor={id} className="cursor-pointer">
        <span className="block text-sm font-semibold text-[var(--ink)]">
          Izinkan Join Bareng Teman / Team
        </span>
        <span className="mt-0.5 block text-xs text-[var(--ink-secondary)]">
          {checked ? TEAM_JOIN_ON_COPY : TEAM_JOIN_OFF_COPY}
        </span>
      </label>
    </div>
  );
}

export function SettingField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
