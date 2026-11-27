import { Circle, RadioButton, WarningCircle } from "@phosphor-icons/react/ssr";

export function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="plp-m-field">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

// Pen fieldset (e.g. n3GpB "Identitas fieldset"): 24px display heading,
// 14px secondary description, then field groups. Rules sit between fieldsets.
export function Fieldset({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="plp-m-fieldset">
      <legend className="plp-m-section-title">{title}</legend>
      {description ? <p className="plp-m-fieldset-desc">{description}</p> : null}
      <div className="plp-m-field-grid">{children}</div>
    </fieldset>
  );
}

// Pen field group: 14/600 label above the control; error state (a8UkbX)
// adds a warning-circle line in status/error under the control.
export function Field({
  id,
  label,
  required,
  error,
  wide,
  hint,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  error?: string;
  wide?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "plp-m-field-group plp-m-field-group--wide" : "plp-m-field-group"}>
      <label htmlFor={id} className="plp-m-field-label">
        {label}
        {required ? " *" : null}
      </label>
      {children}
      {error ? (
        <p className="plp-m-field-error" id={id ? `${id}-error` : undefined}>
          <WarningCircle size={20} aria-hidden />
          {error}
        </p>
      ) : hint ? (
        <p className="plp-m-field-hint">{hint}</p>
      ) : null}
    </div>
  );
}

// Pen choice card (mQ8ov selected / d3fRYs default): radio-button vs circle icon.
export function RadioCard({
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
  const Icon = checked ? RadioButton : Circle;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className="plp-m-choice"
      data-checked={checked || undefined}
    >
      <Icon size={20} aria-hidden weight={checked ? "fill" : "regular"} />
      <span>
        <span className="plp-m-choice-title">{title}</span>
        <span className="plp-m-choice-desc">{desc}</span>
      </span>
    </button>
  );
}
