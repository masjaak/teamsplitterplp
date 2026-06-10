import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";

export const Route = createFileRoute("/complete-profile")({
  head: () => ({
    meta: [{ title: "Lengkapi Profil — Pak Login Pak" }],
  }),
  component: CompleteProfile,
});

const ROLES = ["EXP", "Mid", "Jungle", "Gold", "Roam"] as const;
const RANKS = [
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

function CompleteProfile() {
  const { user, isLoaded } = useUser();
  const createProfile = useMutation(anyApi.profiles.createProfile);

  // Pre-fill from Clerk where possible.
  const [whatsappName, setWhatsappName] = useState(
    () => user?.fullName ?? user?.firstName ?? "",
  );
  const [ingameNickname, setIngameNickname] = useState("");
  const [mobileLegendId, setMobileLegendId] = useState("");
  const [mainRole, setMainRole] = useState<(typeof ROLES)[number] | "">("");
  const [secondaryRole, setSecondaryRole] = useState<
    (typeof ROLES)[number] | ""
  >("");
  const [currentRank, setCurrentRank] = useState<(typeof RANKS)[number] | "">(
    "",
  );
  const [registrationMode, setRegistrationMode] = useState<"solo" | "team">(
    "solo",
  );
  const [allowNotifications, setAllowNotifications] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoaded || !user) {
    return (
      <main className="page-shell calm flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-muted)]">Loading...</p>
      </main>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (!mainRole) {
      toast.error("Main role wajib dipilih.");
      return;
    }
    if (!currentRank) {
      toast.error("Rank wajib dipilih.");
      return;
    }
    setSubmitting(true);
    try {
      await createProfile({
        clerkUserId: user.id,
        whatsappName,
        ingameNickname,
        mobileLegendId,
        mainRole,
        secondaryRole: secondaryRole || undefined,
        currentRank,
        registrationMode,
        allowNotifications,
        avatar: user.imageUrl || undefined,
      });
      toast.success("Profil saved! Welcome aboard 🎉");
      // Hard navigate so the gate re-runs + redirects to /
      if (typeof window !== "undefined") {
        window.location.replace("/");
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal save profil."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-xl py-10">
        <header className="mb-8 text-center">
          <p className="eyebrow">Pak Login Pak</p>
          <h1 className="hero-display-md mt-1">Lengkapi Profil</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Sekali isi, dipake terus buat semua tournament. Lu udah
            login sebagai{" "}
            <span className="font-semibold text-[var(--ink)]">
              {user.primaryEmailAddress?.emailAddress ?? user.id}
            </span>
            .
          </p>
        </header>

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
              <select
                className="soft-input"
                value={mainRole}
                onChange={(e) =>
                  setMainRole(e.target.value as (typeof ROLES)[number])
                }
                required
              >
                <option value="">— Pilih —</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Secondary role (opsional)">
              <select
                className="soft-input"
                value={secondaryRole}
                onChange={(e) =>
                  setSecondaryRole(e.target.value as (typeof ROLES)[number])
                }
              >
                <option value="">— Tidak ada —</option>
                {ROLES.filter((r) => r !== mainRole).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Current rank" required>
            <select
              className="soft-input"
              value={currentRank}
              onChange={(e) =>
                setCurrentRank(e.target.value as (typeof RANKS)[number])
              }
              required
            >
              <option value="">— Pilih —</option>
              {RANKS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </Field>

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
              Kirim push notification kalau ada tournament baru atau
              reminder match. Bisa diubah nanti di settings.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="soft-button-primary !h-12"
          >
            {submitting ? "Saving..." : "Selesai, masuk dashboard"}
          </button>
        </form>
      </div>
    </main>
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
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
        {required && <span className="ml-1 text-destructive">*</span>}
      </span>
      {children}
    </label>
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
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
            {desc}
          </p>
        </div>
      </div>
    </button>
  );
}
