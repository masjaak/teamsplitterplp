import { useState } from "react";
import { MARITAL_STATUS_OPTIONS, type MaritalStatus } from "@/lib/onboarding-eligibility";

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
    <section className="soft-card space-y-5 p-6 sm:p-7" aria-labelledby="eligibility-heading">
      <div>
        <p className="eyebrow">Step 1: Cek Kelayakan</p>
        <h2 id="eligibility-heading" className="mt-1 text-lg font-bold text-[var(--ink)]">
          Sebelum lanjut, cek dulu ya pak
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Pak Login Pak memang dibuat khusus untuk bapak-bapak yang sudah menikah atau berstatus
          duda. Cukup berdasarkan pernyataan Bapak sendiri. Tidak perlu kirim dokumen.
        </p>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-[var(--ink)]">Status pernikahan</legend>
        <div className="space-y-2">
          {MARITAL_STATUS_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors ${
                maritalStatus === option.value
                  ? "border-[var(--ink)] bg-[var(--surface-frame)]"
                  : "border-[var(--line)] hover:border-[var(--line-strong)]"
              }`}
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
                className="mt-1 h-4 w-4 shrink-0"
              />
              <span>
                <span className="block text-sm font-semibold text-[var(--ink)]">
                  {option.label}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {option.description}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {ineligible ? (
        <div
          className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          role="alert"
        >
          <p className="font-semibold">Belum bisa lanjut ke pendaftaran membership.</p>
          <p className="mt-1 leading-relaxed">
            Pak Login Pak saat ini dikhususkan untuk bapak-bapak yang sudah menikah atau berstatus
            duda.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onStatusChange(undefined)}
              className="soft-button-secondary"
            >
              Ubah jawaban
            </button>
            <button type="button" onClick={onExit} className="soft-button-secondary">
              Keluar
            </button>
          </div>
        </div>
      ) : null}

      {maritalStatus && !ineligible ? (
        <label className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
          <input
            type="checkbox"
            checked={eligibilityAttested}
            onChange={(event) => {
              onAttestationChange(event.target.checked);
              setError(null);
            }}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Saya menyatakan informasi yang saya isi benar dan memahami bahwa Pak Login Pak merupakan
            komunitas yang dikhususkan untuk bapak-bapak yang sudah menikah atau berstatus duda.
          </span>
        </label>
      ) : null}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div className="onboarding-actions grid grid-cols-2 gap-2">
        <button type="button" onClick={onExit} className="soft-button-secondary">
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
          className="soft-button-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          Lanjut
        </button>
      </div>
    </section>
  );
}
