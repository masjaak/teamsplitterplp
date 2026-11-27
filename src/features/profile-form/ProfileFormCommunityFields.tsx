import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { DISCOVERY_SOURCE_OPTIONS } from "@/lib/onboarding-eligibility";
import type { ProfileFormValues } from "./model";
import { NONE_VALUE } from "./model";
import { Field, Fieldset, RadioCard } from "./ProfileFormControls";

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

// Pen lJ4Qn: Komunitas → Registrasi turnamen → Persetujuan & notifikasi.
export function ProfileFormCommunityFields({
  staged,
  values,
  onChange,
  reasonError,
}: {
  staged: boolean;
  values: CommunityValues;
  onChange: CommunityChanges;
  reasonError?: string;
}) {
  return (
    <>
      {staged ? (
        <div className="plp-m-intro">
          <p className="eyebrow">Step 3: Kenalan dengan PLP</p>
          <h2 className="plp-m-section-title">Biar Admin lebih kenal</h2>
          <p className="plp-m-body-secondary">
            Jawaban ini membantu review komunitas, bukan tes atau penilaian otomatis.
          </p>
        </div>
      ) : null}

      <Fieldset
        title="Komunitas"
        description="Status persetujuan member tetap ditinjau oleh admin."
      >
        <div
          className="plp-m-field-group plp-m-field-group--wide"
          role="radiogroup"
          aria-labelledby="pf-group-label"
        >
          <p id="pf-group-label" className="plp-m-field-label">
            Sudah join grup komunitas? *
          </p>
          <div className="plp-m-choices">
            <RadioCard
              checked={values.alreadyJoinedCommunityGroup === "yes"}
              onSelect={() => onChange.alreadyJoinedCommunityGroup("yes")}
              title="Sudah"
              desc="Pernah atau sudah ada di grup PLP."
            />
            <RadioCard
              checked={values.alreadyJoinedCommunityGroup === "no"}
              onSelect={() => onChange.alreadyJoinedCommunityGroup("no")}
              title="Belum"
              desc="Baru daftar lewat aplikasi."
            />
          </div>
        </div>
        <Field id="pf-referralName" label="Nama referral (opsional)" wide>
          <input
            id="pf-referralName"
            className="soft-input"
            placeholder="Siapa yang ngajak/kenal dari mana"
            value={values.referralName}
            onChange={(e) => onChange.referralName(e.target.value)}
            maxLength={80}
          />
        </Field>
        <Field
          id="pf-reasonToJoin"
          label="Alasan bergabung"
          required
          wide
          error={reasonError}
          hint={staged ? "Minimal 30 karakter membantu Admin memahami konteksnya." : undefined}
        >
          <textarea
            id="pf-reasonToJoin"
            className="soft-input resize-none"
            placeholder="Tulis singkat aja pak..."
            value={values.reasonToJoin}
            onChange={(e) => onChange.reasonToJoin(e.target.value)}
            maxLength={500}
            required
            {...(reasonError
              ? { "aria-invalid": true, "aria-describedby": "pf-reasonToJoin-error" }
              : {})}
          />
        </Field>
        {staged ? (
          <>
            <fieldset className="plp-m-field-group plp-m-field-group--wide">
              <legend className="plp-m-field-label">Apakah Bapak memiliki anak? (opsional)</legend>
              <div className="plp-m-choices">
                <label
                  className="plp-m-choice"
                  data-checked={values.hasChildren === true || undefined}
                >
                  <input
                    type="radio"
                    name="hasChildren"
                    checked={values.hasChildren === true}
                    onChange={() => onChange.hasChildren(true)}
                  />
                  <span className="plp-m-choice-title">Ya</span>
                </label>
                <label
                  className="plp-m-choice"
                  data-checked={values.hasChildren === false || undefined}
                >
                  <input
                    type="radio"
                    name="hasChildren"
                    checked={values.hasChildren === false}
                    onChange={() => onChange.hasChildren(false)}
                  />
                  <span className="plp-m-choice-title">Belum / Tidak</span>
                </label>
              </div>
            </fieldset>
            <Field id="pf-discoverySource" label="Tahu Pak Login Pak dari mana? (opsional)" wide>
              <SoftSelect
                id="pf-discoverySource"
                value={values.discoverySource || NONE_VALUE}
                onValueChange={(value) =>
                  onChange.discoverySource(value === NONE_VALUE ? "" : value)
                }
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
      </Fieldset>

      <Fieldset title="Registrasi turnamen" description="Pilih cara pendaftaran yang sesuai.">
        <div
          className="plp-m-choices plp-m-field-group--wide"
          role="radiogroup"
          aria-label="Mode registrasi turnamen"
        >
          <RadioCard
            checked={values.registrationMode === "solo"}
            onSelect={() => onChange.registrationMode("solo")}
            title="Solo Player"
            desc="Admin membantu pembagian tim."
          />
          <RadioCard
            checked={values.registrationMode === "team"}
            onSelect={() => onChange.registrationMode("team")}
            title="Team Registration"
            desc="Buat tim dan undang member."
          />
        </div>
      </Fieldset>

      <Fieldset
        title="Persetujuan & notifikasi"
        description={
          staged
            ? "Kedua persetujuan ini wajib dicentang untuk melanjutkan."
            : "Preferensi profil dan izin perangkat dapat berbeda."
        }
      >
        <label className="plp-m-check plp-m-field-group--wide">
          <input
            type="checkbox"
            checked={values.cultureConsent}
            onChange={(e) => {
              onChange.cultureConsent(e.target.checked);
              onChange.consentErrors([]);
            }}
            required
          />
          <span>
            Saya siap mengikuti kultur PLP: dewasa, santai, anti toxic, dan menghargai waktu
            keluarga/member lain. *
          </span>
        </label>
        {staged ? (
          <label className="plp-m-check plp-m-field-group--wide">
            <input
              type="checkbox"
              checked={values.notificationConsent}
              onChange={(e) => {
                onChange.notificationConsent(e.target.checked);
                onChange.consentErrors([]);
              }}
              required
            />
            <span>
              Saya setuju menerima notifikasi penting dari Pak Login Pak, seperti info turnamen,
              pengumuman, dan reminder match. *
            </span>
          </label>
        ) : (
          <label className="plp-m-check plp-m-field-group--wide">
            <input
              type="checkbox"
              checked={values.allowNotifications}
              onChange={(e) => onChange.allowNotifications(e.target.checked)}
            />
            <span>Izinkan notifikasi turnamen dan reminder match di perangkat ini.</span>
          </label>
        )}
        {values.consentErrors.length > 0 ? (
          <div className="plp-m-field-error plp-m-field-group--wide" role="alert">
            {values.consentErrors.map((message) => (
              <p key={message}>{message}</p>
            ))}
          </div>
        ) : null}
      </Fieldset>
    </>
  );
}
