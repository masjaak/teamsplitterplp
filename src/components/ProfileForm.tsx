// Shared profile form for both onboarding (/complete-profile) and
// edit (/profile). Dropdowns use the brand SoftSelect so
// dropdowns don't render OS-default UI.
//
// Layout reuses tokens from styles.css: soft-card, soft-input, eyebrow,
// hero-display-md, ink/ink-secondary/ink-muted CSS variables.

import { useRef, useState } from "react";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { toast } from "sonner";
import {
  DISCOVERY_SOURCE_OPTIONS,
  getDiscoverySourceLabel,
  getMaritalStatusLabel,
  isEligibleMaritalStatus,
} from "@/lib/onboarding-eligibility";
import {
  getMissingOnboardingConsentMessages,
  hasRequiredOnboardingConsents,
} from "@/lib/onboarding-consent";
import { cleanRankStarsValue, isMythicRank } from "@/lib/rank-stars";
import { validateWhatsappNumber } from "@/lib/whatsapp-number";
import { resolveMlbbIdentity } from "@/lib/mlbb-identity";
import { extractErrorMessage } from "@/lib/errors";

export const PROFILE_ROLES = ["EXP", "Mid", "Jungle", "Gold", "Roam"] as const;
export const PROFILE_ROLE_LABELS = {
  EXP: "EXP Lane",
  Mid: "Mid Lane",
  Jungle: "Jungle",
  Gold: "Gold Lane",
  Roam: "Roam",
} as const;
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
// Sentinel value for "no selection" inside Radix Select. Empty string
// is reserved by Radix for "show placeholder" so we substitute this and
// strip it back to "" when storing in component state.
const NONE_VALUE = "__none__";

export type ProfileFormValues = {
  displayName: string;
  plpUsername: string;
  discordUsername: string;
  whatsappName: string;
  ingameNickname: string;
  mobileLegendId: string;
  mlbbServer: string;
  mlbbId: string;
  mlbbServerId: string;
  mainRole: string;
  secondaryRole: string;
  currentRank: string;
  currentRankStars?: number;
  usualPlayTime: string;
  province: string;
  cityOrRegency: string;
  district: string;
  alreadyJoinedCommunityGroup: "yes" | "no";
  referralName: string;
  reasonToJoin: string;
  cultureConsent: boolean;
  notificationConsent: boolean;
  registrationMode: "solo" | "team";
  allowNotifications: boolean;
  maritalStatus?: string;
  eligibilityAttested?: boolean;
  hasChildren?: boolean;
  discoverySource?: string;
};

export type ProfileFormProps = {
  initial?: Partial<ProfileFormValues>;
  /** Called when the user submits valid data. Parent decides if this
   *  hits createProfile or updateProfile. Rejected submits stay in this form. */
  onSubmit: (values: ProfileFormValues) => Promise<void>;
  submitLabel?: string;
  submittingLabel?: string;
  submitErrorFallback?: string;
  staged?: boolean;
  onBack?: () => void;
};

export function ProfileForm({
  initial,
  onSubmit,
  submitLabel = "Selesai, masuk dashboard",
  submittingLabel = "Saving...",
  submitErrorFallback = "Pendaftaran gagal disimpan.",
  staged = false,
  onBack,
}: ProfileFormProps) {
  const [displayName, setDisplayName] = useState(initial?.displayName ?? "");
  const [discordUsername, setDiscordUsername] = useState(initial?.discordUsername ?? "");
  const [whatsappName, setWhatsappName] = useState(initial?.whatsappName ?? "");
  const [ingameNickname, setIngameNickname] = useState(initial?.ingameNickname ?? "");
  const initialMlbb = resolveMlbbIdentity(initial ?? {});
  const [mlbbId, setMlbbId] = useState(initialMlbb.mlbbId ?? "");
  const [mlbbServerId, setMlbbServerId] = useState(initialMlbb.mlbbServerId ?? "");
  const [mainRole, setMainRole] = useState(initial?.mainRole ?? "");
  const [secondaryRole, setSecondaryRole] = useState(initial?.secondaryRole ?? "");
  const [currentRank, setCurrentRank] = useState(initial?.currentRank ?? "");
  const [currentRankStars, setCurrentRankStars] = useState(
    initial?.currentRankStars !== undefined ? String(initial.currentRankStars) : "",
  );
  const [registrationMode, setRegistrationMode] = useState<"solo" | "team">(
    (initial?.registrationMode as "solo" | "team") ?? "solo",
  );
  const [usualPlayTime, setUsualPlayTime] = useState(initial?.usualPlayTime ?? "");
  const [province, setProvince] = useState(initial?.province ?? "");
  const [cityOrRegency, setCityOrRegency] = useState(initial?.cityOrRegency ?? "");
  const [district, setDistrict] = useState(initial?.district ?? "");
  const [alreadyJoinedCommunityGroup, setAlreadyJoinedCommunityGroup] = useState<"yes" | "no">(
    initial?.alreadyJoinedCommunityGroup ?? "no",
  );
  const [referralName, setReferralName] = useState(initial?.referralName ?? "");
  const [reasonToJoin, setReasonToJoin] = useState(initial?.reasonToJoin ?? "");
  const [cultureConsent, setCultureConsent] = useState(initial?.cultureConsent ?? false);
  const [notificationConsent, setNotificationConsent] = useState(
    initial?.notificationConsent ?? (!staged ? true : false),
  );
  const [allowNotifications, setAllowNotifications] = useState(initial?.allowNotifications ?? true);
  const [hasChildren, setHasChildren] = useState<boolean | undefined>(initial?.hasChildren);
  const [discoverySource, setDiscoverySource] = useState(initial?.discoverySource ?? "");
  const [step, setStep] = useState<2 | 3 | 4>(2);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [consentErrors, setConsentErrors] = useState<string[]>([]);
  const submitInFlight = useRef(false);

  const whatsappResult = validateWhatsappNumber(whatsappName);
  const aboutFieldsReady = Boolean(
    displayName.trim() &&
    ingameNickname.trim() &&
    whatsappResult.ok &&
    /^\d+$/.test(mlbbId.trim()) &&
    (!staged || /^\d+$/.test(mlbbServerId.trim())) &&
    mainRole &&
    currentRank &&
    cleanRankStarsValue(currentRankStars, currentRank) !== null &&
    province.trim() &&
    cityOrRegency.trim(),
  );
  const communityFieldsReady = Boolean(
    reasonToJoin.trim() &&
    (!staged || hasRequiredOnboardingConsents(cultureConsent, notificationConsent)),
  );
  const eligibilityReady =
    !staged ||
    (isEligibleMaritalStatus(initial?.maritalStatus) && initial?.eligibilityAttested === true);
  const actionDisabled =
    submitting ||
    (staged && step === 2 && !aboutFieldsReady) ||
    (staged && step === 3 && (!aboutFieldsReady || !communityFieldsReady)) ||
    (staged && step === 4 && (!aboutFieldsReady || !communityFieldsReady || !eligibilityReady));

  function validateAboutFields() {
    if (!displayName.trim()) {
      toast.error("Nama panggilan wajib diisi.");
      return false;
    }
    if (!ingameNickname.trim()) {
      toast.error("Nickname MLBB wajib diisi.");
      return false;
    }
    if (!whatsappResult.ok) {
      toast.error(whatsappResult.error);
      return false;
    }
    if (!/^\d+$/.test(mlbbId.trim())) {
      toast.error("ID MLBB harus berupa angka.");
      return false;
    }
    if (staged && !/^\d+$/.test(mlbbServerId.trim())) {
      toast.error("Server ID MLBB harus berupa angka.");
      return false;
    }
    if (mlbbServerId.trim() && !/^\d+$/.test(mlbbServerId.trim())) {
      toast.error("Server ID MLBB harus berupa angka.");
      return false;
    }
    if (!mainRole) {
      toast.error("Main role wajib dipilih.");
      return false;
    }
    if (!currentRank) {
      toast.error("Rank wajib dipilih.");
      return false;
    }
    if (cleanRankStarsValue(currentRankStars, currentRank) === null) {
      toast.error("Jumlah Bintang wajib angka 0-9999.");
      return false;
    }
    if (!province.trim() || !cityOrRegency.trim()) {
      toast.error("Provinsi dan Kota/Kabupaten wajib diisi.");
      return false;
    }
    return true;
  }

  function validateCommunityFields() {
    if (!reasonToJoin.trim()) {
      toast.error("Alasan join wajib diisi.");
      return false;
    }
    const missingConsentMessages = getMissingOnboardingConsentMessages(
      cultureConsent,
      notificationConsent,
    );
    if (staged && missingConsentMessages.length > 0) {
      setConsentErrors(missingConsentMessages);
      missingConsentMessages.forEach((message) => toast.error(message));
      return false;
    }
    if (!staged && !cultureConsent) {
      setConsentErrors(["Centang persetujuan kultur PLP terlebih dahulu."]);
      toast.error("Centang persetujuan kultur PLP terlebih dahulu.");
      return false;
    }
    setConsentErrors([]);
    return true;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitInFlight.current) return;
    const aboutValid = validateAboutFields();
    if (staged && step === 2) {
      if (aboutValid) setStep(3);
      return;
    }
    const communityValid = validateCommunityFields();
    if (staged && step === 3) {
      if (aboutValid && communityValid) setStep(4);
      return;
    }
    if (!aboutValid || !communityValid || !whatsappResult.ok) return;
    const mythicRank = isMythicRank(currentRank);
    const parsedRankStars = cleanRankStarsValue(currentRankStars, currentRank);
    if (parsedRankStars === null) return;
    submitInFlight.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit({
        displayName: displayName.trim(),
        plpUsername: initial?.plpUsername?.trim() ?? "",
        discordUsername: discordUsername.trim(),
        whatsappName: whatsappResult.value,
        ingameNickname: ingameNickname.trim(),
        mobileLegendId: mlbbId.trim(),
        mlbbServer: mlbbServerId.trim(),
        mlbbId: mlbbId.trim(),
        mlbbServerId: mlbbServerId.trim(),
        mainRole,
        secondaryRole,
        currentRank,
        currentRankStars: mythicRank ? parsedRankStars : undefined,
        usualPlayTime: usualPlayTime.trim(),
        province: province.trim(),
        cityOrRegency: cityOrRegency.trim(),
        district: district.trim(),
        alreadyJoinedCommunityGroup,
        referralName: referralName.trim(),
        reasonToJoin: reasonToJoin.trim(),
        cultureConsent,
        notificationConsent,
        registrationMode,
        allowNotifications,
        maritalStatus: initial?.maritalStatus,
        eligibilityAttested: initial?.eligibilityAttested,
        hasChildren,
        discoverySource: discoverySource || undefined,
      });
    } catch (err) {
      setSubmitError(extractErrorMessage(err, submitErrorFallback));
    } finally {
      submitInFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="soft-card space-y-6 p-6 sm:p-7">
      {submitError ? (
        <p
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800"
          role="alert"
        >
          {submitError}
        </p>
      ) : null}
      {staged ? (
        <div aria-label="Progress onboarding" className="border-b border-[var(--line)] pb-4">
          <ol className="grid grid-cols-4 gap-1">
            {["Cek Kelayakan", "Tentang Bapak", "Kenalan dengan PLP", "Review & Submit"].map(
              (label, index) => {
                const number = index + 1;
                const active = number === step;
                const complete = number < step;
                return (
                  <li key={label} className="text-center">
                    <span
                      className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                        active || complete
                          ? "bg-[var(--ink)] text-[var(--surface)]"
                          : "bg-[var(--surface-frame)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {complete ? "✓" : number}
                    </span>
                    <span
                      className={`mt-1 block text-[10px] leading-tight ${
                        active ? "font-semibold text-[var(--ink)]" : "text-[var(--ink-muted)]"
                      }`}
                    >
                      {label}
                    </span>
                  </li>
                );
              },
            )}
          </ol>
          <p className="mt-3 text-xs text-[var(--ink-muted)]">Langkah {step} dari 4</p>
        </div>
      ) : null}

      {!staged || step === 2 ? (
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
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={80}
              required
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Discord username (opsional)">
              <input
                className="soft-input"
                placeholder="Contoh: reza.plp"
                value={discordUsername}
                onChange={(e) => setDiscordUsername(e.target.value)}
                maxLength={80}
              />
            </Field>

            <Field label="Nomor WhatsApp Grup" required>
              <input
                className="soft-input"
                type="tel"
                inputMode="numeric"
                placeholder="Contoh: 081234567890"
                value={whatsappName}
                onChange={(e) => setWhatsappName(e.target.value)}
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
              value={ingameNickname}
              onChange={(e) => setIngameNickname(e.target.value)}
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
                value={mlbbId}
                onChange={(e) => setMlbbId(e.target.value)}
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
                value={mlbbServerId}
                onChange={(e) => setMlbbServerId(e.target.value)}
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
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                maxLength={80}
                required
              />
            </Field>

            <Field label="Kota/Kabupaten" required>
              <input
                className="soft-input"
                placeholder="Contoh: Kota Bekasi"
                value={cityOrRegency}
                onChange={(e) => setCityOrRegency(e.target.value)}
                maxLength={80}
                required
              />
            </Field>
          </div>

          <Field label="Kecamatan (opsional)">
            <input
              className="soft-input"
              placeholder="Contoh: Rawalumbu"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              maxLength={80}
            />
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Cukup domisili umum. Jangan isi alamat rumah, nomor rumah, atau titik koordinat.
            </p>
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Main role" required>
              <SoftSelect value={mainRole} onValueChange={setMainRole} placeholder="Pilih">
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
                value={secondaryRole || NONE_VALUE}
                onValueChange={(v) => setSecondaryRole(v === NONE_VALUE ? "" : v)}
                placeholder="Tidak ada"
              >
                <SoftSelectItem value={NONE_VALUE}>Tidak ada</SoftSelectItem>
                {PROFILE_ROLES.filter((r) => r !== mainRole).map((r) => (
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
              value={currentRank}
              onValueChange={(value) => {
                setCurrentRank(value);
                if (!isMythicRank(value)) setCurrentRankStars("");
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

          {isMythicRank(currentRank) ? (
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

          <Field label="Biasanya login jam berapa? (opsional)">
            <input
              className="soft-input"
              placeholder="Contoh: 21.00-23.00 WIB"
              value={usualPlayTime}
              onChange={(e) => setUsualPlayTime(e.target.value)}
              maxLength={80}
            />
          </Field>
        </>
      ) : null}

      {!staged || step === 3 ? (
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
                checked={alreadyJoinedCommunityGroup === "yes"}
                onSelect={() => setAlreadyJoinedCommunityGroup("yes")}
                title="Sudah"
                desc="Pernah/sudah ada di grup komunitas PLP."
              />
              <RadioCard
                checked={alreadyJoinedCommunityGroup === "no"}
                onSelect={() => setAlreadyJoinedCommunityGroup("no")}
                title="Belum"
                desc="Baru daftar lewat app, tunggu review admin dulu."
              />
            </div>
          </Field>

          <Field label="Nama referral (opsional)">
            <input
              className="soft-input"
              placeholder="Siapa yang ngajak/kenal dari mana"
              value={referralName}
              onChange={(e) => setReferralName(e.target.value)}
              maxLength={80}
            />
          </Field>

          <Field label="Apa yang bikin Bapak tertarik gabung Pak Login Pak?" required>
            <textarea
              className="soft-input min-h-28 resize-none"
              placeholder="Tulis singkat aja pak..."
              value={reasonToJoin}
              onChange={(e) => setReasonToJoin(e.target.value)}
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
                      checked={hasChildren === true}
                      onChange={() => setHasChildren(true)}
                    />
                    Ya
                  </label>
                  <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-[var(--line)] p-3 text-sm text-[var(--ink-secondary)]">
                    <input
                      type="radio"
                      name="hasChildren"
                      checked={hasChildren === false}
                      onChange={() => setHasChildren(false)}
                    />
                    Belum / Tidak
                  </label>
                </div>
              </fieldset>

              <Field label="Tahu Pak Login Pak dari mana? (opsional)">
                <SoftSelect
                  value={discoverySource || NONE_VALUE}
                  onValueChange={(value) => setDiscoverySource(value === NONE_VALUE ? "" : value)}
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
                    checked={cultureConsent}
                    onChange={(e) => {
                      setCultureConsent(e.target.checked);
                      setConsentErrors([]);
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
                    checked={notificationConsent}
                    onChange={(e) => {
                      setNotificationConsent(e.target.checked);
                      setConsentErrors([]);
                    }}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--line-strong)]"
                    required
                  />
                  <span>
                    Saya setuju menerima notifikasi penting dari Pak Login Pak, seperti info
                    turnamen, pengumuman, dan reminder match.
                  </span>
                </label>
              </div>
              {consentErrors.length > 0 ? (
                <div className="mt-2 space-y-1 text-sm text-destructive" role="alert">
                  {consentErrors.map((message) => (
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
                  checked={cultureConsent}
                  onChange={(e) => setCultureConsent(e.target.checked)}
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
                  checked={allowNotifications}
                  onChange={(e) => setAllowNotifications(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--line-strong)]"
                />
                <span className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                  Izinkan notifikasi turnamen dan reminder match di perangkat ini.
                </span>
              </label>
            </>
          )}
        </>
      ) : null}

      {staged && step === 4 ? (
        <div>
          <p className="eyebrow">Step 4: Review & Submit</p>
          <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Cek sekali lagi, pak</h2>
          <dl className="mt-4 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-4 text-sm">
            <ReviewRow
              label="Status pernikahan"
              value={getMaritalStatusLabel(initial?.maritalStatus)}
            />
            <ReviewRow label="Nama panggilan" value={displayName || "-"} />
            <ReviewRow label="Nickname MLBB" value={ingameNickname || "-"} />
            <ReviewRow label="Domisili" value={`${cityOrRegency || "-"}, ${province || "-"}`} />
            <ReviewRow label="Alasan join" value={reasonToJoin || "-"} />
            <ReviewRow
              label="Tahu dari"
              value={getDiscoverySourceLabel(discoverySource || undefined)}
            />
            <ReviewRow
              label="Punya anak"
              value={
                hasChildren === undefined ? "Tidak diisi" : hasChildren ? "Ya" : "Belum / Tidak"
              }
            />
            <ReviewRow label="Pernyataan" value="Sudah dicentang" />
          </dl>
        </div>
      ) : null}

      {staged ? (
        <div
          className={`onboarding-actions grid gap-2 ${
            step === 4 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2"
          }`}
        >
          <button
            type="button"
            onClick={() => (step === 2 ? onBack?.() : setStep(step === 4 ? 3 : 2))}
            className="soft-button-secondary w-full"
          >
            {step === 2 ? "Kembali" : "Sebelumnya"}
          </button>
          <button type="submit" disabled={actionDisabled} className="soft-button-primary w-full">
            {submitting ? submittingLabel : step === 4 ? submitLabel : "Lanjut"}
          </button>
        </div>
      ) : (
        <button type="submit" disabled={submitting} className="soft-button-primary">
          {submitting ? submittingLabel : submitLabel}
        </button>
      )}
    </form>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <dt className="text-xs font-semibold text-[var(--ink-muted)]">{label}</dt>
      <dd className="text-right text-[var(--ink)]">{value}</dd>
    </div>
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
