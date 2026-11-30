import type { ReactNode } from "react";

/** Label/value rows; rows without a value are omitted rather than shown empty. */
export function Fields({ rows }: { rows: Array<[label: string, value: ReactNode]> }) {
  const visible = rows.filter(([, value]) => value !== null && value !== undefined && value !== "");
  if (visible.length === 0) return null;
  return (
    <dl className="plp-m-fields plp-m-hub-fields">
      {visible.map(([label, value]) => (
        <div key={label} className="plp-m-field">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
