import {
  STEPS,
  FORMAT_OPTIONS,
  bestOfSummary,
  squadRegistrationArgs,
  defaultLocalDate,
  createIdempotencyKey,
  type CompetitionType,
  type EventFormat,
} from "./event-wizard-model";
import { StepHeading, Field, ReviewRow } from "./TournamentWizardFields";
import { useEventFormat } from "./useEventFormat";
import { BestOfFields, GroupPlayoffNote, SquadClashPresetCard } from "./FormatPresetNotes";
import { Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { localInputToIso } from "@/lib/match-schedule";
import { createTournamentEvent } from "@/lib/tournaments";
import { ArrowLeft, ArrowRight, Check, ShieldCheck, Trophy } from "lucide-react";
import { toast } from "sonner";

export function TournamentNewPage() {
  const [adminToken, setAdminToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : getAdminToken(),
  );
  if (!adminToken) {
    return (
      <AdminLoginGate pageTitle="Buat Event" onUnlock={() => setAdminToken(getAdminToken())} />
    );
  }
  return (
    <AdminCapabilityGate capability="tournament_management">
      <TournamentNewContent />
    </AdminCapabilityGate>
  );
}

function TournamentNewContent() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [competitionType, setCompetitionType] = useState<CompetitionType>("5v5");
  const [capacity, setCapacity] = useState(8);
  const format = useEventFormat(setCompetitionType, setCapacity);
  const { formatPreset, setFormatPreset, bestOf, setBestOf, playoffBestOf } = format;
  const { setPlayoffBestOf, finalBestOf, setFinalBestOf, squadMode, setSquadMode } = format;
  const [timezoneLabel, setTimezoneLabel] = useState<"WIB" | "WITA" | "WIT">("WIB");
  const [registrationStartsLocal, setRegistrationStartsLocal] = useState(() =>
    defaultLocalDate(1, 20),
  );
  const [registrationDeadlineLocal, setRegistrationDeadlineLocal] = useState(() =>
    defaultLocalDate(7, 23),
  );
  const [matchLocal, setMatchLocal] = useState(() => defaultLocalDate(14, 20));
  const [openRegistration, setOpenRegistration] = useState(false);
  const [customRoomCode, setCustomRoomCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useRef<string | null>(null);
  const idempotencyFingerprint = useRef<string | null>(null);

  const targetPlayers = competitionType === "5v5" ? capacity * 5 : capacity;
  const maxCapacity = competitionType === "5v5" ? 40 : 256;
  const isDoubleElimination = formatPreset.includes("double");
  const hasPlayoffStage = formatPreset.includes("_to_");

  function validateStep(targetStep: number) {
    if (targetStep === 0 && !name.trim()) return "Masukkan nama event terlebih dahulu.";
    if (
      targetStep === 1 &&
      (!Number.isInteger(capacity) || capacity < 2 || capacity > maxCapacity)
    ) {
      return competitionType === "5v5"
        ? `Kapasitas harus 2–${maxCapacity} tim.`
        : `Kapasitas harus 2–${maxCapacity} pemain.`;
    }
    if (targetStep === 2) {
      const registrationStart = localInputToIso(registrationStartsLocal, timezoneLabel);
      const registrationDeadline = localInputToIso(registrationDeadlineLocal, timezoneLabel);
      const eventStart = localInputToIso(matchLocal, timezoneLabel);
      if (!registrationStart || !registrationDeadline || !eventStart) {
        return "Lengkapi tanggal buka/tutup pendaftaran dan tanggal event.";
      }
      const startMs = Date.parse(registrationStart);
      const deadlineMs = Date.parse(registrationDeadline);
      const eventMs = Date.parse(eventStart);
      if (deadlineMs <= Date.now() || eventMs <= Date.now()) {
        return "Deadline pendaftaran dan tanggal event harus di masa depan.";
      }
      if (!(startMs < deadlineMs && deadlineMs < eventMs)) {
        return "Urutan tanggal harus buka pendaftaran → tutup pendaftaran → event.";
      }
      if (openRegistration && startMs > Date.now()) {
        return "Pendaftaran langsung dibuka hanya jika tanggal mulai sudah tiba.";
      }
    }
    return null;
  }

  function goNext() {
    const validation = validateStep(step);
    if (validation) {
      setError(validation);
      return;
    }
    setError(null);
    setStep((current) => Math.min(STEPS.length - 1, current + 1));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (step < STEPS.length - 1) {
      goNext();
      return;
    }
    for (let index = 0; index < 3; index++) {
      const validation = validateStep(index);
      if (validation) {
        setStep(index);
        setError(validation);
        return;
      }
    }

    setSaving(true);
    setError(null);
    const fingerprint = JSON.stringify([
      name.trim(),
      competitionType,
      capacity,
      formatPreset,
      timezoneLabel,
      registrationStartsLocal,
      registrationDeadlineLocal,
      matchLocal,
      bestOf,
      hasPlayoffStage ? playoffBestOf : null,
      finalBestOf,
      openRegistration,
      squadMode && competitionType === "5v5" && format.maxSubstitutes,
      customRoomCode.trim(),
    ]);
    if (idempotencyFingerprint.current !== fingerprint || !idempotencyKey.current) {
      idempotencyFingerprint.current = fingerprint;
      idempotencyKey.current = createIdempotencyKey();
    }
    try {
      const result = await createTournamentEvent({
        idempotencyKey: idempotencyKey.current,
        name: name.trim(),
        competitionType,
        capacity,
        formatPreset,
        registrationStartsAt: localInputToIso(registrationStartsLocal, timezoneLabel),
        registrationDeadlineAt: localInputToIso(registrationDeadlineLocal, timezoneLabel),
        matchAt: localInputToIso(matchLocal, timezoneLabel),
        timezoneLabel,
        openRegistration,
        ...squadRegistrationArgs(squadMode && competitionType === "5v5", format.maxSubstitutes),
        bestOf: Number(bestOf),
        playoffBestOf: hasPlayoffStage ? Number(playoffBestOf) : undefined,
        finalBestOf: Number(finalBestOf),
        customRoomCode: customRoomCode.trim() || undefined,
      });
      toast.success("Event dan room pendaftaran dibuat.");
      await navigate({
        to: "/admin/tournaments/$tournamentId",
        params: { tournamentId: result.tournamentId },
        search: { tab: "overview" },
      });
    } catch (submitError) {
      setError(extractErrorMessage(submitError, "Gagal membuat event."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell
      currentPath="/admin/tournaments"
      title="Buat Event"
      subtitle="Atur kompetisi sekali. Room pendaftaran dan tournament disiapkan bersama."
    >
      <div className="mx-auto max-w-4xl space-y-5">
        <Button asChild variant="ghost" size="sm">
          <Link to="/admin/tournaments">
            <ArrowLeft /> Kembali ke daftar event
          </Link>
        </Button>

        <form
          onSubmit={submit}
          className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]"
        >
          <div className="border-b border-[var(--line)] px-4 py-4 sm:px-6">
            <ol aria-label="Langkah pembuatan event" className="grid grid-cols-4 gap-2">
              {STEPS.map((label, index) => (
                <li
                  key={label}
                  aria-current={step === index ? "step" : undefined}
                  className={`flex items-center gap-2 text-xs font-semibold ${index <= step ? "text-[var(--ink)]" : "text-[var(--ink-muted)]"}`}
                >
                  <span
                    className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full border ${index < step ? "border-[var(--action)] bg-[var(--action)] text-[var(--surface)]" : index === step ? "border-[var(--ink)] bg-[var(--surface-frame)]" : "border-[var(--line)] bg-[var(--surface)]"}`}
                  >
                    {index < step ? <Check className="size-3.5" /> : index + 1}
                  </span>
                  <span className="hidden sm:inline">{label}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="min-h-[360px] p-4 sm:p-6">
            {step === 0 && (
              <div className="space-y-5">
                <StepHeading eyebrow="01 · Event" title="Apa yang akan diselenggarakan?" />
                <Field label="Nama event">
                  <Input
                    autoFocus
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={120}
                    placeholder="Contoh: PLP Community Cup"
                  />
                </Field>
                <Field label="Tipe kompetisi" grouped>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(
                      [
                        [
                          "5v5",
                          "5v5 Team",
                          "Member daftar sendiri lalu dibagi menjadi tim lima pemain.",
                        ],
                        [
                          "1vs1",
                          "1vs1 Individual",
                          "Setiap peserta masuk sebagai satu pemain bracket.",
                        ],
                      ] as const
                    ).map(([value, title, description]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={competitionType === value}
                        onClick={() => setCompetitionType(value)}
                        className={`rounded-xl border p-4 text-left transition-colors ${competitionType === value ? "border-[var(--ink)] bg-[var(--surface-frame)]" : "border-[var(--line)] hover:border-[var(--ink-muted)]"}`}
                      >
                        <span className="flex items-center gap-2 font-semibold">
                          <Trophy className="size-4" /> {title}
                        </span>
                        <span className="mt-2 block text-xs leading-relaxed text-[var(--ink-muted)]">
                          {description}
                        </span>
                      </button>
                    ))}
                  </div>
                </Field>
                <SquadClashPresetCard
                  onApply={format.applySquadClashPreset}
                  squadMode={squadMode && competitionType === "5v5"}
                  onSquadMode={setSquadMode}
                  maxSubstitutes={format.maxSubstitutes}
                  onMaxSubstitutes={format.setMaxSubstitutes}
                />
                <Field label="Format kompetisi">
                  <SoftSelect
                    value={formatPreset}
                    onValueChange={(value) => setFormatPreset(value as EventFormat)}
                  >
                    {FORMAT_OPTIONS.map(([value, label]) => (
                      <SoftSelectItem key={value} value={value}>
                        {label}
                      </SoftSelectItem>
                    ))}
                  </SoftSelect>
                </Field>
                {formatPreset === "group_to_single" && <GroupPlayoffNote />}
                {isDoubleElimination && (
                  <div className="rounded-xl border border-[var(--action)]/25 bg-[var(--surface-frame)] p-3 text-sm">
                    <p className="font-semibold">Grand Final Reset aktif</p>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      Jika pemenang Lower Bracket memenangkan Grand Final pertama, reset match akan
                      dibuka.
                    </p>
                  </div>
                )}
              </div>
            )}

            {step === 1 && (
              <div className="space-y-5">
                <StepHeading eyebrow="02 · Kapasitas" title="Tentukan jumlah peserta utama." />
                <Field label={competitionType === "5v5" ? "Jumlah tim" : "Jumlah pemain"}>
                  <Input
                    autoFocus
                    type="number"
                    min={2}
                    max={maxCapacity}
                    value={capacity}
                    onChange={(event) => setCapacity(Number(event.target.value))}
                  />
                </Field>
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                    Kuota pendaftar utama
                  </p>
                  <p className="mt-1 text-2xl font-bold">
                    {targetPlayers.toLocaleString("id-ID")} pemain
                  </p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    {competitionType === "5v5"
                      ? `${capacity} tim × 5 pemain. Waitlist terpisah dari kuota ini.`
                      : "Satu pemain menjadi satu peserta bracket. Waitlist terpisah dari kuota ini."}
                  </p>
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  Batas katalog identitas saat ini:{" "}
                  {competitionType === "5v5" ? "40 tim" : "256 pemain"}.
                </p>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <StepHeading
                  eyebrow="03 · Waktu & akses"
                  title="Atur pendaftaran dan jadwal event."
                />
                <Field label="Zona waktu event">
                  <SoftSelect
                    value={timezoneLabel}
                    onValueChange={(value) => setTimezoneLabel(value as "WIB" | "WITA" | "WIT")}
                  >
                    <SoftSelectItem value="WIB">WIB · UTC+7</SoftSelectItem>
                    <SoftSelectItem value="WITA">WITA · UTC+8</SoftSelectItem>
                    <SoftSelectItem value="WIT">WIT · UTC+9</SoftSelectItem>
                  </SoftSelect>
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Pendaftaran dibuka">
                    <Input
                      type="datetime-local"
                      value={registrationStartsLocal}
                      onChange={(event) => setRegistrationStartsLocal(event.target.value)}
                    />
                  </Field>
                  <Field label="Pendaftaran ditutup">
                    <Input
                      type="datetime-local"
                      value={registrationDeadlineLocal}
                      onChange={(event) => setRegistrationDeadlineLocal(event.target.value)}
                    />
                  </Field>
                  <Field label="Event dimulai" className="sm:col-span-2">
                    <Input
                      type="datetime-local"
                      value={matchLocal}
                      onChange={(event) => setMatchLocal(event.target.value)}
                    />
                  </Field>
                  <BestOfFields
                    hasPlayoffStage={hasPlayoffStage}
                    values={[bestOf, playoffBestOf, finalBestOf]}
                    setters={[setBestOf, setPlayoffBestOf, setFinalBestOf]}
                  />
                </div>
                <Field label="Kode room (opsional)">
                  <Input
                    value={customRoomCode}
                    onChange={(event) => setCustomRoomCode(event.target.value)}
                    maxLength={40}
                    placeholder="Dibuat otomatis jika kosong"
                  />
                </Field>
                <label className="flex items-start gap-3 rounded-xl border border-[var(--line)] p-4">
                  <input
                    type="checkbox"
                    checked={openRegistration}
                    onChange={(event) => setOpenRegistration(event.target.checked)}
                    className="mt-0.5 size-4 accent-[var(--action)]"
                  />
                  <span>
                    <span className="block text-sm font-semibold">
                      Buka pendaftaran setelah dibuat
                    </span>
                    <span className="mt-1 block text-xs text-[var(--ink-muted)]">
                      Jika tanggal buka masih akan datang, event disimpan sebagai draft.
                    </span>
                  </span>
                </label>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <StepHeading
                  eyebrow="04 · Review"
                  title="Periksa ringkasan sebelum membuat event."
                />
                <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="eyebrow">Event baru</p>
                      <h2 className="mt-1 text-xl font-bold">{name.trim() || "Nama event"}</h2>
                    </div>
                    <Badge variant="outline">{competitionType}</Badge>
                  </div>
                  <dl className="mt-5 grid gap-x-5 gap-y-4 text-sm sm:grid-cols-2">
                    <ReviewRow
                      label="Format"
                      value={
                        FORMAT_OPTIONS.find(([value]) => value === formatPreset)?.[1] ??
                        formatPreset
                      }
                    />
                    <ReviewRow
                      label="Kapasitas"
                      value={`${capacity} ${competitionType === "5v5" ? "tim" : "pemain"} · ${targetPlayers} pemain`}
                    />
                    <ReviewRow label="Kuota utama" value={`${targetPlayers} pemain`} />
                    <ReviewRow
                      label="Best of"
                      value={bestOfSummary(hasPlayoffStage, bestOf, playoffBestOf, finalBestOf)}
                    />
                    <ReviewRow
                      label="Pendaftaran"
                      value={`${registrationStartsLocal.replace("T", " ")} – ${registrationDeadlineLocal.replace("T", " ")} ${timezoneLabel}`}
                    />
                    <ReviewRow
                      label="Event"
                      value={`${matchLocal.replace("T", " ")} ${timezoneLabel}`}
                    />
                    <ReviewRow
                      label="Publikasi"
                      value={openRegistration ? "Pendaftaran dibuka" : "Simpan sebagai draft"}
                    />
                    <ReviewRow
                      label="Room"
                      value={customRoomCode.trim() || "Kode dibuat otomatis"}
                    />
                  </dl>
                </div>
                <div className="flex gap-3 rounded-xl border border-[var(--action)]/25 bg-[var(--surface-frame)] p-4 text-sm">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0" />
                  <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                    Satu proses membuat room pendaftaran dan tournament canonical. Registrasi solo
                    dan quota waitlist akan aktif untuk event baru ini.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="mt-5 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/5 px-4 py-3 text-sm text-[var(--danger)]"
              >
                {error}
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-[var(--line)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setError(null);
                setStep((current) => Math.max(0, current - 1));
              }}
              disabled={step === 0 || saving}
            >
              <ArrowLeft /> Kembali
            </Button>
            {step < STEPS.length - 1 ? (
              <Button type="button" onClick={goNext}>
                Lanjut <ArrowRight />
              </Button>
            ) : (
              <Button type="submit" disabled={saving}>
                {saving ? "Membuat event…" : "Buat event"}
              </Button>
            )}
          </div>
        </form>
      </div>
    </AdminShell>
  );
}
