import { useState } from "react";
import { MARITAL_STATUS_OPTIONS, type MaritalStatus } from "@/lib/onboarding-eligibility";
import { OnboardingProgress } from "@/features/profile-form/OnboardingProgress";

export function EligibilityStep({
  maritalStatus,
  eligibilityAttested,
  onStatusChange,
  onAttestationChange,
  onContinue,
  onExit,
}: {
  maritalStatus?: MaritalStatus;
  eligibilityAttested: boolean;
  onStatusChange: (value: MaritalStatus | undefined) => void;
  onAttestationChange: (value: boolean) => void;
  onContinue: () => void;
  onExit: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const ineligible = maritalStatus === "never_married";

  return (
    <section className="plp-m-profile-form" aria-labelledby="eligibility-heading">
      <OnboardingProgress step={1} />
      <div className="plp-m-intro">
        <h2 id="eligibility-heading" className="plp-m-section-title">
          Sebelum lanjut, cek dulu ya pak
        </h2>
        <p className="plp-m-body-secondary">
          Pak Login Pak memang dibuat khusus untuk bapak-bapak yang sudah menikah atau berstatus
          duda. Cukup berdasarkan pernyataan Bapak sendiri. Tidak perlu kirim dokumen.
        </p>
      </div>

      <fieldset className="plp-m-field-group">
        <legend className="plp-m-field-label">Status pernikahan *</legend>
        <div className="plp-m-choices plp-m-choices--stack">
          {MARITAL_STATUS_OPTIONS.map((option) => (
            <label
              key={option.value}
              className="plp-m-choice"
              data-checked={maritalStatus === option.value || undefined}
            >
              <input
                type="radio"
                name="maritalStatus"
                value={option.value}
                checked={maritalStatus === option.value}
                onChange={() => {
                  onStatusChange(option.value);
                  setError(null);
                }}
              />
              <span>
                <span className="plp-m-choice-title">{option.label}</span>
                <span className="plp-m-choice-desc">{option.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {ineligible ? (
        <div className="plp-m-feedback plp-m-feedback--warning" role="alert">
          <p className="plp-m-feedback-title">Belum bisa lanjut ke pendaftaran membership.</p>
          <p className="plp-m-body-secondary">
            Pak Login Pak saat ini dikhususkan untuk bapak-bapak yang sudah menikah atau berstatus
            duda.
          </p>
          <div className="plp-m-form-actions">
            <button
              type="button"
              onClick={() => onStatusChange(undefined)}
              className="plp-m-btn plp-m-btn--secondary"
            >
              Ubah jawaban
            </button>
            <button type="button" onClick={onExit} className="plp-m-btn plp-m-btn--tertiary">
              Keluar
            </button>
          </div>
        </div>
      ) : null}

      {maritalStatus && !ineligible ? (
        <label className="plp-m-check">
          <input
            type="checkbox"
            checked={eligibilityAttested}
            onChange={(event) => {
              onAttestationChange(event.target.checked);
              setError(null);
            }}
          />
          <span>
            Saya menyatakan informasi yang saya isi benar dan memahami bahwa Pak Login Pak merupakan
            komunitas yang dikhususkan untuk bapak-bapak yang sudah menikah atau berstatus duda.
          </span>
        </label>
      ) : null}

      {error ? (
        <p className="plp-m-field-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="onboarding-actions plp-m-form-actions plp-m-form-actions--pair">
        <button type="button" onClick={onExit} className="plp-m-btn plp-m-btn--secondary">
          Keluar
        </button>
        <button
          type="button"
          disabled={!maritalStatus || ineligible || !eligibilityAttested}
          onClick={() => {
            if (!eligibilityAttested) {
              setError("Pernyataan kelayakan wajib dicentang.");
              return;
            }
            onContinue();
          }}
          className="plp-m-btn"
        >
          Lanjut
        </button>
      </div>
    </section>
  );
}
