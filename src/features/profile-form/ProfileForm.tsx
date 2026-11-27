// Shared profile form for onboarding and profile editing.
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { isEligibleMaritalStatus } from "@/lib/onboarding-eligibility";
import {
  hasRequiredOnboardingConsents,
  getMissingOnboardingConsentMessages,
} from "@/lib/onboarding-consent";
import { cleanRankStarsValue, isMythicRank } from "@/lib/rank-stars";
import { validateWhatsappNumber } from "@/lib/whatsapp-number";
import { resolveMlbbIdentity } from "@/lib/mlbb-identity";
import { extractErrorMessage } from "@/lib/errors";
import { ProfileFormAboutFields, type FieldErrors } from "./ProfileFormAboutFields";
import { ProfileFormCommunityFields } from "./ProfileFormCommunityFields";
import { ProfileFormReviewStep } from "./ProfileFormReviewStep";
import { type ProfileFormProps } from "./model";

export function ProfileForm({
  initial,
  onSubmit,
  submitLabel = "Selesai, masuk dashboard",
  submittingLabel = "Saving...",
  submitErrorFallback = "Pendaftaran gagal disimpan.",
  staged = false,
  onBack,
  onCancel,
  onDirtyChange,
  accountSection,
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
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const submitInFlight = useRef(false);
  // Unsaved-changes tracking (Pen b7u1L): compare against the first render.
  const snapshot = JSON.stringify([
    displayName,
    discordUsername,
    whatsappName,
    ingameNickname,
    mlbbId,
    mlbbServerId,
    mainRole,
    secondaryRole,
    currentRank,
    currentRankStars,
    registrationMode,
    usualPlayTime,
    province,
    cityOrRegency,
    district,
    alreadyJoinedCommunityGroup,
    referralName,
    reasonToJoin,
    cultureConsent,
    notificationConsent,
    allowNotifications,
    hasChildren,
    discoverySource,
  ]);
  const initialSnapshot = useRef(snapshot);
  const dirty = snapshot !== initialSnapshot.current;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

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

  // Inline errors per Pen a8UkbX: every invalid field is marked, focus goes to the first.
  function validateAboutFields() {
    const errors: FieldErrors = {};
    if (!displayName.trim()) errors.displayName = "Nama panggilan wajib diisi.";
    if (!whatsappResult.ok) errors.whatsappName = whatsappResult.error;
    if (!ingameNickname.trim()) errors.ingameNickname = "Nickname MLBB wajib diisi.";
    if (!/^\d+$/.test(mlbbId.trim())) errors.mlbbId = "ID MLBB harus berupa angka.";
    if ((staged || mlbbServerId.trim()) && !/^\d+$/.test(mlbbServerId.trim()))
      errors.mlbbServerId = "Server ID MLBB harus berupa angka.";
    if (!mainRole) errors.mainRole = "Main role wajib dipilih.";
    if (!currentRank) errors.currentRank = "Rank wajib dipilih.";
    else if (cleanRankStarsValue(currentRankStars, currentRank) === null)
      errors.currentRankStars = "Jumlah Bintang wajib angka 0-9999.";
    if (!province.trim()) errors.province = "Provinsi wajib diisi.";
    if (!cityOrRegency.trim()) errors.cityOrRegency = "Kota/Kabupaten wajib diisi.";
    return reportErrors(errors);
  }

  function reportErrors(errors: FieldErrors, focus = true) {
    setFieldErrors((current) => ({ ...current, ...errors }));
    const first = Object.keys(errors)[0];
    if (!first) return true;
    if (focus) document.getElementById(`pf-${first}`)?.focus();
    return false;
  }

  function validateCommunityFields(focus = true) {
    if (!reasonToJoin.trim())
      return reportErrors({ reasonToJoin: "Alasan join wajib diisi." }, focus);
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
    setFieldErrors({});
    const aboutValid = validateAboutFields();
    if (staged && step === 2) {
      if (aboutValid) setStep(3);
      return;
    }
    const communityValid = validateCommunityFields(aboutValid);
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
    <form onSubmit={submit} className="plp-m-profile-form" noValidate>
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
        <ProfileFormAboutFields
          staged={staged}
          values={{
            displayName,
            discordUsername,
            whatsappName,
            ingameNickname,
            mlbbId,
            mlbbServerId,
            mainRole,
            secondaryRole,
            currentRank,
            currentRankStars,
            usualPlayTime,
            province,
            cityOrRegency,
            district,
          }}
          errors={fieldErrors}
          onChange={{
            displayName: setDisplayName,
            discordUsername: setDiscordUsername,
            whatsappName: setWhatsappName,
            ingameNickname: setIngameNickname,
            mlbbId: setMlbbId,
            mlbbServerId: setMlbbServerId,
            mainRole: setMainRole,
            secondaryRole: setSecondaryRole,
            currentRank: setCurrentRank,
            currentRankStars: setCurrentRankStars,
            usualPlayTime: setUsualPlayTime,
            province: setProvince,
            cityOrRegency: setCityOrRegency,
            district: setDistrict,
          }}
        />
      ) : null}
      {!staged || step === 3 ? (
        <ProfileFormCommunityFields
          staged={staged}
          reasonError={fieldErrors.reasonToJoin}
          values={{
            alreadyJoinedCommunityGroup,
            referralName,
            reasonToJoin,
            hasChildren,
            discoverySource,
            registrationMode,
            cultureConsent,
            notificationConsent,
            allowNotifications,
            consentErrors,
          }}
          onChange={{
            alreadyJoinedCommunityGroup: setAlreadyJoinedCommunityGroup,
            referralName: setReferralName,
            reasonToJoin: setReasonToJoin,
            hasChildren: setHasChildren,
            discoverySource: setDiscoverySource,
            registrationMode: setRegistrationMode,
            cultureConsent: setCultureConsent,
            notificationConsent: setNotificationConsent,
            allowNotifications: setAllowNotifications,
            consentErrors: setConsentErrors,
          }}
        />
      ) : null}
      {staged && step === 4 ? (
        <ProfileFormReviewStep
          values={{
            maritalStatus: initial?.maritalStatus,
            displayName,
            ingameNickname,
            cityOrRegency,
            province,
            reasonToJoin,
            discoverySource,
            hasChildren,
          }}
        />
      ) : null}
      {!staged ? accountSection : null}
      {submitError ? (
        // Pen WvDgz "Form outcome / failed": values stay in the form.
        <section className="plp-m-feedback plp-m-feedback--error" role="alert">
          <p className="plp-m-feedback-title">Perubahan belum tersimpan</p>
          <p className="plp-m-body-secondary">{submitError} Isianmu tetap ada.</p>
          {!staged ? (
            <button
              type="submit"
              disabled={submitting}
              className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
            >
              Coba simpan lagi
            </button>
          ) : null}
        </section>
      ) : null}
      {staged ? (
        <div
          className={`onboarding-actions plp-m-form-actions${step === 4 ? "" : " plp-m-form-actions--pair"}`}
        >
          <button
            type="button"
            onClick={() => (step === 2 ? onBack?.() : setStep(step === 4 ? 3 : 2))}
            className="plp-m-btn plp-m-btn--secondary"
          >
            {step === 2 ? "Kembali" : "Sebelumnya"}
          </button>
          <button type="submit" disabled={actionDisabled} className="plp-m-btn">
            {submitting ? submittingLabel : step === 4 ? submitLabel : "Lanjut"}
          </button>
        </div>
      ) : (
        <div className="plp-m-form-actions">
          <button
            type="submit"
            disabled={submitting}
            aria-busy={submitting || undefined}
            className="plp-m-btn"
          >
            {submitting ? submittingLabel : submitLabel}
          </button>
          {onCancel ? (
            <button type="button" onClick={onCancel} className="plp-m-btn plp-m-btn--secondary">
              Batal edit
            </button>
          ) : null}
        </div>
      )}
    </form>
  );
}
