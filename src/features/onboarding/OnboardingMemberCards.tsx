import type { SafeRow } from "./types";

// Plain label/value list, same as the Player Passport fields (Pen Aoh2E).
export function RowPreview({ row }: { row: SafeRow }) {
  return (
    <dl className="plp-m-fields plp-m-onboarding-row">
      <Field label="Nickname MLBB" value={row.mlbbNickname ?? row.plpUsername} />
      <Field label="Role" value={row.role} />
      <Field label="Rank" value={row.rank} />
      <Field label="ID MLBB" value={row.mlbbId} />
      {row.emailMasked && <Field label="Email" value={row.emailMasked} />}
    </dl>
  );
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="plp-m-field">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

// Pen feedback (kdmxX) with its tone; neutral when no tone is given.
export function InfoCard({
  icon,
  title,
  body,
  tone = "neutral",
}: {
  icon?: React.ReactNode;
  title: string;
  body: string;
  tone?: "neutral" | "success" | "warning";
}) {
  return (
    <div className={`plp-m-feedback plp-m-feedback--${tone} plp-m-onboarding-info`}>
      {icon}
      <div>
        <h2 className="plp-m-feedback-title">{title}</h2>
        <p className="plp-m-body-secondary">{body}</p>
      </div>
    </div>
  );
}
