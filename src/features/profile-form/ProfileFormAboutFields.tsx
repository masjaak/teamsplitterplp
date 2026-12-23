import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { isMythicRank } from "@/lib/rank-stars";
import {
  PROFILE_RANKS,
  PROFILE_ROLES,
  PROFILE_ROLE_LABELS,
  NONE_VALUE,
  type ProfileFormValues,
} from "./model";
import { Field, Fieldset } from "./ProfileFormControls";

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
export type FieldErrors = Partial<Record<keyof AboutValues | "reasonToJoin", string>>;

const invalid = (errors: FieldErrors, key: keyof FieldErrors) =>
  errors[key] ? { "aria-invalid": true as const, "aria-describedby": `pf-${key}-error` } : {};

// Field order follows Pen lJ4Qn (390) / lSqpv (1440): Identitas → Mobile Legends → Domisili.
export function ProfileFormAboutFields({
  staged,
  values,
  onChange,
  errors = {},
}: {
  staged: boolean;
  values: AboutValues;
  onChange: AboutChanges;
  errors?: FieldErrors;
}) {
  return (
    <>
      {staged ? (
        <div className="plp-m-intro">
          <h2 className="plp-m-section-title">Data dasar mabar</h2>
          <p className="plp-m-body-secondary">
            Isi yang perlu saja supaya Admin gampang kenal dan verifikasi.
          </p>
        </div>
      ) : null}
      <Fieldset title="Identitas" description="Nickname MLBB harus unik antar member.">
        <Field id="pf-displayName" label="Nama panggilan" required error={errors.displayName}>
          <input
            id="pf-displayName"
            className="soft-input"
            placeholder="Contoh: Reza"
            value={values.displayName}
            onChange={(e) => onChange.displayName(e.target.value)}
            maxLength={80}
            required
            {...invalid(errors, "displayName")}
          />
        </Field>
        <Field id="pf-discordUsername" label="Discord username (opsional)">
          <input
            id="pf-discordUsername"
            className="soft-input"
            placeholder="Contoh: reza.plp"
            value={values.discordUsername}
            onChange={(e) => onChange.discordUsername(e.target.value)}
            maxLength={80}
          />
        </Field>
        <Field
          id="pf-whatsappName"
          label="Nomor WhatsApp grup"
          required
          error={errors.whatsappName}
          hint="Gunakan nomor WhatsApp aktif yang dipakai bergabung di grup PLP."
        >
          <input
            id="pf-whatsappName"
            className="soft-input"
            type="tel"
            inputMode="numeric"
            placeholder="Contoh: 081234567890"
            value={values.whatsappName}
            onChange={(e) => onChange.whatsappName(e.target.value)}
            maxLength={80}
            required
            {...invalid(errors, "whatsappName")}
          />
        </Field>
        <Field id="pf-ingameNickname" label="Nickname MLBB" required error={errors.ingameNickname}>
          <input
            id="pf-ingameNickname"
            className="soft-input"
            placeholder="Contoh: SenjataRahasia"
            value={values.ingameNickname}
            onChange={(e) => onChange.ingameNickname(e.target.value)}
            maxLength={32}
            required
            {...invalid(errors, "ingameNickname")}
          />
        </Field>
      </Fieldset>

      <Fieldset
        title="Mobile Legends"
        description="Data ini dipakai untuk kebutuhan mabar dan pembagian tim."
      >
        <Field id="pf-mlbbId" label="ID MLBB" required error={errors.mlbbId}>
          <input
            id="pf-mlbbId"
            className="soft-input"
            placeholder="Contoh: 579604835"
            value={values.mlbbId}
            onChange={(e) => onChange.mlbbId(e.target.value)}
            inputMode="numeric"
            pattern="[0-9]+"
            maxLength={32}
            required
            {...invalid(errors, "mlbbId")}
          />
        </Field>
        <Field
          id="pf-mlbbServerId"
          label={staged ? "Server ID" : "Server ID (opsional)"}
          required={staged}
          error={errors.mlbbServerId}
        >
          <input
            id="pf-mlbbServerId"
            className="soft-input"
            placeholder="Contoh: 8310"
            value={values.mlbbServerId}
            onChange={(e) => onChange.mlbbServerId(e.target.value)}
            inputMode="numeric"
            pattern="[0-9]+"
            maxLength={8}
            required={staged}
            {...invalid(errors, "mlbbServerId")}
          />
        </Field>
        <Field id="pf-mainRole" label="Main role" required error={errors.mainRole}>
          <SoftSelect
            id="pf-mainRole"
            value={values.mainRole}
            onValueChange={onChange.mainRole}
            placeholder="Pilih"
          >
            {PROFILE_ROLES.map((r) => (
              <SoftSelectItem key={r} value={r}>
                <span translate="no" className="notranslate">
                  {PROFILE_ROLE_LABELS[r]}
                </span>
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </Field>
        <Field
          id="pf-secondaryRole"
          label="Secondary role (opsional)"
          hint="Wajib diisi kalau mau daftar turnamen solo."
        >
          <SoftSelect
            id="pf-secondaryRole"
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
        <Field
          id="pf-currentRank"
          label="Current rank"
          required
          error={errors.currentRank}
          wide={!isMythicRank(values.currentRank)}
        >
          <SoftSelect
            id="pf-currentRank"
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
          <Field
            id="pf-currentRankStars"
            label="Jumlah bintang"
            required
            error={errors.currentRankStars}
            hint="Jumlah bintang dipakai untuk sortir pemain dengan rank Mythic ke atas."
          >
            <input
              id="pf-currentRankStars"
              className="soft-input"
              type="number"
              min={0}
              max={9999}
              step={1}
              placeholder="Contoh: 125"
              value={values.currentRankStars}
              onChange={(e) => onChange.currentRankStars(e.target.value)}
              required
              {...invalid(errors, "currentRankStars")}
            />
          </Field>
        ) : null}
        <Field id="pf-usualPlayTime" label="Biasanya login (opsional)" wide>
          <input
            id="pf-usualPlayTime"
            className="soft-input"
            placeholder="Contoh: 21.00-23.00 WIB"
            value={values.usualPlayTime}
            onChange={(e) => onChange.usualPlayTime(e.target.value)}
            maxLength={80}
          />
        </Field>
      </Fieldset>

      <Fieldset
        title="Domisili"
        description="Cukup domisili umum. Jangan isi alamat rumah atau koordinat."
      >
        <Field id="pf-province" label="Provinsi" required error={errors.province}>
          <input
            id="pf-province"
            className="soft-input"
            placeholder="Contoh: Jawa Barat"
            value={values.province}
            onChange={(e) => onChange.province(e.target.value)}
            maxLength={80}
            required
            {...invalid(errors, "province")}
          />
        </Field>
        <Field id="pf-cityOrRegency" label="Kota / kabupaten" required error={errors.cityOrRegency}>
          <input
            id="pf-cityOrRegency"
            className="soft-input"
            placeholder="Contoh: Kota Bekasi"
            value={values.cityOrRegency}
            onChange={(e) => onChange.cityOrRegency(e.target.value)}
            maxLength={80}
            required
            {...invalid(errors, "cityOrRegency")}
          />
        </Field>
        <Field id="pf-district" label="Kecamatan (opsional)" wide>
          <input
            id="pf-district"
            className="soft-input"
            placeholder="Contoh: Rawalumbu"
            value={values.district}
            onChange={(e) => onChange.district(e.target.value)}
            maxLength={80}
          />
        </Field>
      </Fieldset>
    </>
  );
}
