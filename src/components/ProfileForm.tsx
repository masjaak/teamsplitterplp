// Shared profile form for both onboarding (/complete-profile) and
// edit (/profile). Native <select> replaced with brand SoftSelect so
// dropdowns don't render OS-default UI.
//
// Layout reuses tokens from styles.css: soft-card, soft-input, eyebrow,
// hero-display-md, ink/ink-secondary/ink-muted CSS variables.

import { useState } from "react";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { toast } from "sonner";

export const PROFILE_ROLES = ["EXP", "Mid", "Jungle", "Gold", "Roam"] as const;
export const PROFILE_RANKS = [
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;
const MYTHIC_RANKS = new Set(["Mythic", "Mythical Honor", "Mythical Glory", "Mythical Immortal"]);

// Sentinel value for "no selection" inside Radix Select — empty string
// is reserved by Radix for "show placeholder" so we substitute this and
// strip it back to "" when storing in component state.
const NONE_VALUE = "__none__";

export type ProfileFormValues = {
  whatsappName: string;
  ingameNickname: string;
  mobileLegendId: string;
  mainRole: string;
  secondaryRole: string;
  currentRank: string;
  currentRankStars?: number;
  registrationMode: "solo" | "team";
  allowNotifications: boolean;
};

export type ProfileFormProps = {
  initial?: Partial<ProfileFormValues>;
  /** Called when the user submits valid data. Parent decides if this
   *  hits createProfile or updateProfile. Throw to surface as toast. */
  onSubmit: (values: ProfileFormValues) => Promise<void>;
  submitLabel?: string;
  submittingLabel?: string;
};

export function ProfileForm({
  initial,
  onSubmit,
  submitLabel = "Selesai, masuk dashboard",
  submittingLabel = "Saving...",
}: ProfileFormProps) {
  const [whatsappName, setWhatsappName] = useState(initial?.whatsappName ?? "");
  const [ingameNickname, setIngameNickname] = useState(initial?.ingameNickname ?? "");
  const [mobileLegendId, setMobileLegendId] = useState(initial?.mobileLegendId ?? "");
  const [mainRole, setMainRole] = useState(initial?.mainRole ?? "");
  const [secondaryRole, setSecondaryRole] = useState(initial?.secondaryRole ?? "");
  const [currentRank, setCurrentRank] = useState(initial?.currentRank ?? "");
  const [currentRankStars, setCurrentRankStars] = useState(
    initial?.currentRankStars !== undefined ? String(initial.currentRankStars) : "",
  );
  const [registrationMode, setRegistrationMode] = useState<"solo" | "team">(
    (initial?.registrationMode as "solo" | "team") ?? "solo",
  );
  const [allowNotifications, setAllowNotifications] = useState(initial?.allowNotifications ?? true);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!mainRole) {
      toast.error("Main role wajib dipilih.");
      return;
    }
    if (!currentRank) {
      toast.error("Rank wajib dipilih.");
      return;
    }
    const mythicRank = MYTHIC_RANKS.has(currentRank);
    const parsedRankStars = currentRankStars === "" ? 0 : Number(currentRankStars);
    if (
      mythicRank &&
      (!Number.isInteger(parsedRankStars) || parsedRankStars < 0 || parsedRankStars > 9999)
    ) {
      toast.error("Jumlah Bintang wajib angka 0-9999.");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        whatsappName: whatsappName.trim(),
        ingameNickname: ingameNickname.trim(),
        mobileLegendId: mobileLegendId.trim(),
        mainRole,
        secondaryRole,
        currentRank,
        currentRankStars: mythicRank ? parsedRankStars : undefined,
        registrationMode,
        allowNotifications,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="soft-card space-y-5 p-6 sm:p-7">
      <Field label="Nama (untuk WhatsApp grup)" required>
        <input
          className="soft-input"
          placeholder="Contoh: Reza Pahlevi"
          value={whatsappName}
          onChange={(e) => setWhatsappName(e.target.value)}
          maxLength={80}
          required
        />
      </Field>

      <Field label="Nickname in-game (Mobile Legends)" required>
        <input
          className="soft-input"
          placeholder="Contoh: SenjataRahasia"
          value={ingameNickname}
          onChange={(e) => setIngameNickname(e.target.value)}
          maxLength={32}
          required
        />
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Harus unik antar member — yang udah dipake gak bisa diklaim.
        </p>
      </Field>

      <Field label="Mobile Legends ID" required>
        <input
          className="soft-input"
          placeholder="Contoh: 12345678 (Server 1234)"
          value={mobileLegendId}
          onChange={(e) => setMobileLegendId(e.target.value)}
          maxLength={32}
          required
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Main role" required>
          <SoftSelect value={mainRole} onValueChange={setMainRole} placeholder="— Pilih —">
            {PROFILE_ROLES.map((r) => (
              <SoftSelectItem key={r} value={r}>
                {r}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </Field>

        <Field label="Secondary role (opsional)">
          <SoftSelect
            value={secondaryRole || NONE_VALUE}
            onValueChange={(v) => setSecondaryRole(v === NONE_VALUE ? "" : v)}
            placeholder="— Tidak ada —"
          >
            <SoftSelectItem value={NONE_VALUE}>— Tidak ada —</SoftSelectItem>
            {PROFILE_ROLES.filter((r) => r !== mainRole).map((r) => (
              <SoftSelectItem key={r} value={r}>
                {r}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </Field>
      </div>

      <Field label="Current rank" required>
        <SoftSelect
          value={currentRank}
          onValueChange={(value) => {
            setCurrentRank(value);
            if (!MYTHIC_RANKS.has(value)) setCurrentRankStars("");
          }}
          placeholder="— Pilih —"
        >
          {PROFILE_RANKS.map((r) => (
            <SoftSelectItem key={r} value={r}>
              {r}
            </SoftSelectItem>
          ))}
        </SoftSelect>
      </Field>

      {MYTHIC_RANKS.has(currentRank) ? (
        <Field label="Jumlah Bintang" required>
          <input
            className="soft-input"
            type="number"
            min={0}
            max={9999}
            step={1}
            placeholder="Contoh: 125"
            value={currentRankStars}
            onChange={(e) => setCurrentRankStars(e.target.value)}
            required
          />
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Dipakai untuk sortir pemain dengan rank Mythic ke atas.
          </p>
        </Field>
      ) : null}

      <Field label="Mode registrasi tournament" required>
        <div className="grid gap-2 sm:grid-cols-2">
          <RadioCard
            checked={registrationMode === "solo"}
            onSelect={() => setRegistrationMode("solo")}
            title="Solo Player"
            desc="Admin yang assign tim. Cocok kalau lu fleksibel + percaya bracket."
          />
          <RadioCard
            checked={registrationMode === "team"}
            onSelect={() => setRegistrationMode("team")}
            title="Team Registration"
            desc="Lu bikin tim sendiri, undang member, daftar full squad."
          />
        </div>
      </Field>

      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={allowNotifications}
          onChange={(e) => setAllowNotifications(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-[var(--line-strong)]"
        />
        <span className="text-sm text-[var(--ink-secondary)]">
          Kirim push notification kalau ada tournament baru atau reminder match. Bisa diubah nanti
          di settings.
        </span>
      </label>

      <button type="submit" disabled={submitting} className="soft-button-primary">
        {submitting ? submittingLabel : submitLabel}
      </button>
    </form>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
        {required && <span className="ml-1 text-destructive">*</span>}
      </p>
      {children}
    </div>
  );
}

function RadioCard({
  checked,
  onSelect,
  title,
  desc,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  desc: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={
        "rounded-2xl border p-4 text-left transition-colors " +
        (checked
          ? "border-[var(--ink)] bg-[var(--surface-frame)]"
          : "border-[var(--line)] hover:border-[var(--line-strong)]")
      }
      aria-pressed={checked}
    >
      <div className="flex items-start gap-3">
        <span
          className={
            "mt-0.5 inline-block h-4 w-4 shrink-0 rounded-full border-2 " +
            (checked
              ? "border-[var(--ink)] bg-[var(--ink)]"
              : "border-[var(--line-strong)] bg-transparent")
          }
        />
        <div>
          <p className="text-sm font-semibold text-[var(--ink)]">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">{desc}</p>
        </div>
      </div>
    </button>
  );
}
