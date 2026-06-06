import { useState } from "react";
import { Check } from "lucide-react";

export type ComboCandidate = {
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole?: string;
  rank: string;
};

/**
 * Nickname field with autocomplete over players who already registered solo.
 * Picking one fills the whole member row (so the team uses the SAME nickname
 * → the solo row gets absorbed, no duplicate). Typing a name that isn't in
 * the list stays free-text for brand-new players.
 */
export function PlayerPickerCombobox({
  value,
  onType,
  onPick,
  candidates,
  placeholder = "Nickname ML (pilih dari solo / ketik baru)",
}: {
  value: string;
  onType: (s: string) => void;
  onPick: (c: ComboCandidate) => void;
  candidates: ComboCandidate[];
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const q = value.trim().toLowerCase();
  const matches = (
    q
      ? candidates.filter(
          (c) =>
            c.nickname.toLowerCase().includes(q) || c.name.toLowerCase().includes(q),
        )
      : candidates
  ).slice(0, 8);
  const exact = candidates.some((c) => c.nickname.toLowerCase() === q);

  return (
    <div className="relative">
      <input
        className="soft-input"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => {
          onType(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && matches.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-[color:var(--line)] bg-[var(--surface)] p-1 shadow-[0_18px_40px_rgba(15,23,42,0.12)]">
          {!exact && (
            <li className="px-3 py-1.5 text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Sudah daftar solo
            </li>
          )}
          {matches.map((c) => (
            <li key={c.nickname}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onPick(c);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-[var(--surface-frame)]"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-[var(--ink)]">
                    {c.nickname}
                  </span>
                  <span className="block truncate text-[11px] text-[var(--ink-muted)]">
                    {c.name} · {c.mainRole}
                    {c.rank ? ` · ${c.rank}` : ""}
                  </span>
                </span>
                {c.nickname.toLowerCase() === q && (
                  <Check className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
