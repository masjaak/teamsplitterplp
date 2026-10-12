import { cloneElement, isValidElement, useId, type ReactElement } from "react";
import { Label } from "@/components/ui/label";

export function StepHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div>
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="mt-1 text-xl font-bold sm:text-2xl">{title}</h1>
    </div>
  );
}

export function Field({
  label,
  className,
  grouped = false,
  children,
}: {
  label: string;
  className?: string;
  grouped?: boolean;
  children: React.ReactNode;
}) {
  const controlId = useId();
  if (grouped) {
    return (
      <fieldset className={className}>
        <legend className="mb-2 text-sm font-medium leading-none">{label}</legend>
        {children}
      </fieldset>
    );
  }
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<{ id?: string }>, { id: controlId })
    : children;
  return (
    <div className={className}>
      <Label htmlFor={controlId} className="mb-2 block">
        {label}
      </Label>
      {control}
    </div>
  );
}

export function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--ink-muted)]">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
