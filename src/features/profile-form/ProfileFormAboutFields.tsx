import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { isMythicRank } from "@/lib/rank-stars";
import {
  PROFILE_RANKS,
  PROFILE_ROLES,
  PROFILE_ROLE_LABELS,
  NONE_VALUE,
  type ProfileFormValues,
} from "./model";
import { Field } from "./ProfileFormControls";

type AboutValues = Pick<
  ProfileFormValues,
  | "displayName"
  | "discordUsername"
  | "whatsappName"
  | "ingameNickname"
  | "mlbbId"
  | "mlbbServerId"
  | "mainRole"
  | "secondaryRole"
  | "currentRank"
  | "usualPlayTime"
  | "province"
  | "cityOrRegency"
  | "district"
> & { currentRankStars: string };

type AboutChanges = { [Key in keyof AboutValues]: (value: AboutValues[Key]) => void };

export function ProfileFormAboutFields({
  staged,
  values,
  onChange,
}: {
  staged: boolean;
  values: AboutValues;
  onChange: AboutChanges;
}) {
  return (
    <>
      {staged ? (
        <div>
          <p className="eyebrow">Step 2: Tentang Bapak</p>
          <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Data dasar mabar</h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Isi yang perlu saja supaya Admin gampang kenal dan verifikasi.
          </p>
        </div>
      ) : null}
      <h3 className="pt-1 text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
        Identitas
      </h3>
      <Field label="Nama panggilan" required>
        <input
          className="soft-input"
          placeholder="Contoh: Reza"
          value={values.displayName}
          onChange={(e) => onChange.displayName(e.target.value)}
          maxLength={80}
          required
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Discord username (opsional)">
          <input
            className="soft-input"
            placeholder="Contoh: reza.plp"
            value={values.discordUsername}
            onChange={(e) => onChange.discordUsername(e.target.value)}
            maxLength={80}
          />
        </Field>

        <Field label="Nomor WhatsApp Grup" required>
          <input
            className="soft-input"
            type="tel"
            inputMode="numeric"
            placeholder="Contoh: 081234567890"
            value={values.whatsappName}
            onChange={(e) => onChange.whatsappName(e.target.value)}
            maxLength={80}
            required
          />
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Masukkan nomor WhatsApp aktif yang digunakan untuk bergabung di grup PLP agar admin
            mudah melakukan verifikasi.
          </p>
        </Field>
      </div>

      <Field label="Nickname MLBB" required>
        <input
          className="soft-input"
          placeholder="Contoh: SenjataRahasia"
          value={values.ingameNickname}
          onChange={(e) => onChange.ingameNickname(e.target.value)}
          maxLength={32}
          required
        />
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Harus unik antar member. Nickname yang sudah dipakai tidak bisa diklaim.
        </p>
      </Field>

      <h3 className="pt-1 text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
        Mobile Legends
      </h3>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="ID MLBB" required>
          <input
            className="soft-input"
            placeholder="Contoh: 579604835"
            value={values.mlbbId}
            onChange={(e) => onChange.mlbbId(e.target.value)}
            inputMode="numeric"
            pattern="[0-9]+"
            maxLength={32}
            required
          />
        </Field>

        <Field label="Server ID" required={staged}>
          <input
            className="soft-input"
            placeholder="Contoh: 8310"
            value={values.mlbbServerId}
            onChange={(e) => onChange.mlbbServerId(e.target.value)}
            inputMode="numeric"
            pattern="[0-9]+"
            maxLength={8}
            required={staged}
          />
        </Field>
      </div>

      <h3 className="pt-1 text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
        Domisili
      </h3>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Provinsi" required>
          <input
            className="soft-input"
            placeholder="Contoh: Jawa Barat"
            value={values.province}
            onChange={(e) => onChange.province(e.target.value)}
            maxLength={80}
            required
          />
        </Field>

        <Field label="Kota/Kabupaten" required>
          <input
            className="soft-input"
            placeholder="Contoh: Kota Bekasi"
            value={values.cityOrRegency}
            onChange={(e) => onChange.cityOrRegency(e.target.value)}
            maxLength={80}
            required
          />
        </Field>
      </div>

      <Field label="Kecamatan (opsional)">
        <input
          className="soft-input"
          placeholder="Contoh: Rawalumbu"
          value={values.district}
          onChange={(e) => onChange.district(e.target.value)}
          maxLength={80}
        />
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Cukup domisili umum. Jangan isi alamat rumah, nomor rumah, atau titik koordinat.
        </p>
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Main role" required>
          <SoftSelect value={values.mainRole} onValueChange={onChange.mainRole} placeholder="Pilih">
            {PROFILE_ROLES.map((r) => (
              <SoftSelectItem key={r} value={r}>
                <span translate="no" className="notranslate">
                  {PROFILE_ROLE_LABELS[r]}
                </span>
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </Field>

        <Field label="Secondary role (opsional)">
          <SoftSelect
            value={values.secondaryRole || NONE_VALUE}
            onValueChange={(v) => onChange.secondaryRole(v === NONE_VALUE ? "" : v)}
            placeholder="Tidak ada"
          >
            <SoftSelectItem value={NONE_VALUE}>Tidak ada</SoftSelectItem>
            {PROFILE_ROLES.filter((r) => r !== values.mainRole).map((r) => (
              <SoftSelectItem key={r} value={r}>
                <span translate="no" className="notranslate">
                  {PROFILE_ROLE_LABELS[r]}
                </span>
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </Field>
      </div>

      <Field label="Current rank" required>
        <SoftSelect
          value={values.currentRank}
          onValueChange={(value) => {
            onChange.currentRank(value);
            if (!isMythicRank(value)) onChange.currentRankStars("");
          }}
          placeholder="Pilih"
        >
          {PROFILE_RANKS.map((r) => (
            <SoftSelectItem key={r} value={r}>
              {r}
            </SoftSelectItem>
          ))}
        </SoftSelect>
      </Field>

      {isMythicRank(values.currentRank) ? (
        <Field label="Jumlah Bintang" required>
          <input
            className="soft-input"
            type="number"
            min={0}
            max={9999}
            step={1}
            placeholder="Contoh: 125"
            value={values.currentRankStars}
            onChange={(e) => onChange.currentRankStars(e.target.value)}
            required
          />
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Dipakai untuk sortir pemain dengan rank Mythic ke atas.
          </p>
        </Field>
      ) : null}

      <Field label="Biasanya login jam berapa? (opsional)">
        <input
          className="soft-input"
          placeholder="Contoh: 21.00-23.00 WIB"
          value={values.usualPlayTime}
          onChange={(e) => onChange.usualPlayTime(e.target.value)}
          maxLength={80}
        />
      </Field>
    </>
  );
}
