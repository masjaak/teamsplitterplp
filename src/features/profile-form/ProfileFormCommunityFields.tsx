import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { DISCOVERY_SOURCE_OPTIONS } from "@/lib/onboarding-eligibility";
import type { ProfileFormValues } from "./model";
import { NONE_VALUE } from "./model";
import { Field, RadioCard } from "./ProfileFormControls";

type CommunityValues = {
  alreadyJoinedCommunityGroup: ProfileFormValues["alreadyJoinedCommunityGroup"];
  referralName: string;
  reasonToJoin: string;
  hasChildren: boolean | undefined;
  discoverySource: string;
  registrationMode: ProfileFormValues["registrationMode"];
  cultureConsent: boolean;
  notificationConsent: boolean;
  allowNotifications: boolean;
  consentErrors: string[];
};

type CommunityChanges = { [Key in keyof CommunityValues]: (value: CommunityValues[Key]) => void };

export function ProfileFormCommunityFields({
  staged,
  values,
  onChange,
}: {
  staged: boolean;
  values: CommunityValues;
  onChange: CommunityChanges;
}) {
  return (
    <>
      {staged ? (
        <div>
          <p className="eyebrow">Step 3: Kenalan dengan PLP</p>
          <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Biar Admin lebih kenal</h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Jawaban ini membantu review komunitas, bukan tes atau penilaian otomatis.
          </p>
        </div>
      ) : null}

      <Field label="Sudah join grup komunitas?" required>
        <div className="grid gap-2 sm:grid-cols-2">
          <RadioCard
            checked={values.alreadyJoinedCommunityGroup === "yes"}
            onSelect={() => onChange.alreadyJoinedCommunityGroup("yes")}
            title="Sudah"
            desc="Pernah/sudah ada di grup komunitas PLP."
          />
          <RadioCard
            checked={values.alreadyJoinedCommunityGroup === "no"}
            onSelect={() => onChange.alreadyJoinedCommunityGroup("no")}
            title="Belum"
            desc="Baru daftar lewat app, tunggu review admin dulu."
          />
        </div>
      </Field>

      <Field label="Nama referral (opsional)">
        <input
          className="soft-input"
          placeholder="Siapa yang ngajak/kenal dari mana"
          value={values.referralName}
          onChange={(e) => onChange.referralName(e.target.value)}
          maxLength={80}
        />
      </Field>

      <Field label="Apa yang bikin Bapak tertarik gabung Pak Login Pak?" required>
        <textarea
          className="soft-input min-h-28 resize-none"
          placeholder="Tulis singkat aja pak..."
          value={values.reasonToJoin}
          onChange={(e) => onChange.reasonToJoin(e.target.value)}
          maxLength={500}
          required
        />
        {staged ? (
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Minimal 30 karakter membantu Admin memahami konteksnya.
          </p>
        ) : null}
      </Field>

      {staged ? (
        <>
          <fieldset>
            <legend className="mb-1 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Apakah Bapak memiliki anak? (opsional)
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-[var(--line)] p-3 text-sm text-[var(--ink-secondary)]">
                <input
                  type="radio"
                  name="hasChildren"
                  checked={values.hasChildren === true}
                  onChange={() => onChange.hasChildren(true)}
                />
                Ya
              </label>
              <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-[var(--line)] p-3 text-sm text-[var(--ink-secondary)]">
                <input
                  type="radio"
                  name="hasChildren"
                  checked={values.hasChildren === false}
                  onChange={() => onChange.hasChildren(false)}
                />
                Belum / Tidak
              </label>
            </div>
          </fieldset>

          <Field label="Tahu Pak Login Pak dari mana? (opsional)">
            <SoftSelect
              value={values.discoverySource || NONE_VALUE}
              onValueChange={(value) => onChange.discoverySource(value === NONE_VALUE ? "" : value)}
              placeholder="Pilih"
            >
              <SoftSelectItem value={NONE_VALUE}>Pilih</SoftSelectItem>
              {DISCOVERY_SOURCE_OPTIONS.map((option) => (
                <SoftSelectItem key={option.value} value={option.value}>
                  {option.label}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </Field>
        </>
      ) : null}

      <Field label="Mode registrasi tournament" required>
        <div className="grid gap-2 sm:grid-cols-2">
          <RadioCard
            checked={values.registrationMode === "solo"}
            onSelect={() => onChange.registrationMode("solo")}
            title="Solo Player"
            desc="Admin yang assign tim. Cocok kalau lu fleksibel + percaya bracket."
          />
          <RadioCard
            checked={values.registrationMode === "team"}
            onSelect={() => onChange.registrationMode("team")}
            title="Team Registration"
            desc="Lu bikin tim sendiri, undang member, daftar full squad."
          />
        </div>
      </Field>

      {staged ? (
        <fieldset className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
          <legend className="px-1 text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
            Sebelum lanjut <span className="ml-1 font-semibold normal-case">Wajib</span>
          </legend>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            Kedua persetujuan ini wajib dicentang untuk melanjutkan.
          </p>
          <div className="mt-3 space-y-2">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-2 py-2 text-sm leading-relaxed text-[var(--ink-secondary)] hover:bg-[var(--surface)]">
              <input
                type="checkbox"
                checked={values.cultureConsent}
                onChange={(e) => {
                  onChange.cultureConsent(e.target.checked);
                  onChange.consentErrors([]);
                }}
                className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--line-strong)]"
                required
              />
              <span>
                Saya siap mengikuti kultur PLP: dewasa, santai, anti toxic, dan menghargai waktu
                keluarga/member lain.
              </span>
            </label>

            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-2 py-2 text-sm leading-relaxed text-[var(--ink-secondary)] hover:bg-[var(--surface)]">
              <input
                type="checkbox"
                checked={values.notificationConsent}
                onChange={(e) => {
                  onChange.notificationConsent(e.target.checked);
                  onChange.consentErrors([]);
                }}
                className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--line-strong)]"
                required
              />
              <span>
                Saya setuju menerima notifikasi penting dari Pak Login Pak, seperti info turnamen,
                pengumuman, dan reminder match.
              </span>
            </label>
          </div>
          {values.consentErrors.length > 0 ? (
            <div className="mt-2 space-y-1 text-sm text-destructive" role="alert">
              {values.consentErrors.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
          ) : null}
        </fieldset>
      ) : (
        <>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-2 py-2">
            <input
              type="checkbox"
              checked={values.cultureConsent}
              onChange={(e) => onChange.cultureConsent(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--line-strong)]"
              required
            />
            <span className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              Saya siap mengikuti kultur PLP: dewasa, santai, anti toxic, dan menghargai waktu
              keluarga/member lain.
            </span>
          </label>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-2 py-2">
            <input
              type="checkbox"
              checked={values.allowNotifications}
              onChange={(e) => onChange.allowNotifications(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--line-strong)]"
            />
            <span className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              Izinkan notifikasi turnamen dan reminder match di perangkat ini.
            </span>
          </label>
        </>
      )}
    </>
  );
}
