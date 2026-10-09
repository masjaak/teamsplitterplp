import { getDiscoverySourceLabel, getMaritalStatusLabel } from "@/lib/onboarding-eligibility";
import type { ProfileFormValues } from "./model";
import { ReviewRow } from "./ProfileFormControls";

type ReviewValues = Pick<
  ProfileFormValues,
  | "maritalStatus"
  | "displayName"
  | "ingameNickname"
  | "cityOrRegency"
  | "province"
  | "reasonToJoin"
  | "discoverySource"
  | "hasChildren"
>;

export function ProfileFormReviewStep({ values }: { values: ReviewValues }) {
  return (
    <div>
      <p className="eyebrow">Step 4: Review & Submit</p>
      <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Cek sekali lagi, pak</h2>
      <dl className="mt-4 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-4 text-sm">
        <ReviewRow label="Status pernikahan" value={getMaritalStatusLabel(values.maritalStatus)} />
        <ReviewRow label="Nama panggilan" value={values.displayName || "-"} />
        <ReviewRow label="Nickname MLBB" value={values.ingameNickname || "-"} />
        <ReviewRow
          label="Domisili"
          value={`${values.cityOrRegency || "-"}, ${values.province || "-"}`}
        />
        <ReviewRow label="Alasan join" value={values.reasonToJoin || "-"} />
        <ReviewRow
          label="Tahu dari"
          value={getDiscoverySourceLabel(values.discoverySource || undefined)}
        />
        <ReviewRow
          label="Punya anak"
          value={
            values.hasChildren === undefined
              ? "Tidak diisi"
              : values.hasChildren
                ? "Ya"
                : "Belum / Tidak"
          }
        />
        <ReviewRow label="Pernyataan" value="Sudah dicentang" />
      </dl>
    </div>
  );
}
