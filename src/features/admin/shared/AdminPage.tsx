import type { CSSProperties, ReactNode } from "react";

/** V01.1 section tabs: wrapping pill buttons, for use with the house Tabs. */
export const ADMIN_TAB_LIST = "h-auto flex-wrap justify-start gap-3 bg-transparent p-0";
export const ADMIN_TAB =
  "min-h-11 rounded-2xl border border-[var(--line)] bg-[var(--surface-subtle)] px-4 text-sm font-semibold text-[var(--ink)] data-[state=active]:bg-[var(--surface)]";

/** Pair with forceMount: panels stay mounted, so unsaved editor state survives a tab switch. */
export const ADMIN_TAB_PANEL = "mt-0 data-[state=inactive]:hidden";

/** V01.1 page title block: the shell owns breadcrumb/h1, the page owns its h2. */
export function AdminPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h2 className="font-['PLP_Member_Display'] text-[26px] font-bold text-[var(--ink)] sm:text-[32px]">
          {title}
        </h2>
        {description && (
          <p className="mt-2 max-w-3xl text-base text-[var(--ink-secondary)]">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2 sm:shrink-0">{actions}</div>}
    </header>
  );
}

/** Subtle guidance block used under V01.1 tables ("Readiness", "Identitas tetap", …). */
export function AdminNote({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside
      role="note"
      className="rounded-md bg-[var(--surface-subtle)] p-4 text-sm text-[var(--ink)]"
    >
      <p className="font-semibold">{title}</p>
      <div className="mt-1">{children}</div>
    </aside>
  );
}

export type AdminRecordColumn<T> = {
  header: string;
  cell: (row: T) => ReactNode;
  /** title: record heading on mobile (no label); actions: full-width footer on mobile. */
  kind?: "title" | "text" | "actions";
};

/**
 * One record list for every width: column grid from md (768px), labeled
 * "Kolom · nilai" records below it. Rows come from the caller's real query.
 */
export function AdminRecordTable<T>({
  label,
  columns,
  rows,
  rowKey,
  template,
  loadingText,
  emptyText,
}: {
  label: string;
  columns: AdminRecordColumn<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  /** CSS grid-template-columns for md+ (each row is its own grid: no `auto` tracks). */
  template?: string;
  loadingText: string;
  emptyText: ReactNode;
}) {
  const style = {
    "--admin-cols": template ?? `repeat(${columns.length}, minmax(0, 1fr))`,
  } as CSSProperties;
  const grid = "md:grid md:[grid-template-columns:var(--admin-cols)] md:items-center md:gap-4";
  return (
    <div
      role="table"
      aria-label={label}
      style={style}
      className="border-y border-[var(--line)] bg-[var(--surface)]"
    >
      <div
        role="row"
        className={`hidden border-b border-[var(--line)] bg-[var(--surface-subtle)] px-4 py-3 text-xs font-semibold text-[var(--ink-secondary)] ${grid}`}
      >
        {columns.map((column) => (
          <span key={column.header} role="columnheader">
            {column.header}
          </span>
        ))}
      </div>
      {rows === undefined && (
        <p role="status" className="p-4 text-sm text-[var(--ink-secondary)]">
          {loadingText}
        </p>
      )}
      {rows !== undefined && rows.length === 0 && (
        <div className="p-4 text-sm text-[var(--ink-secondary)]">{emptyText}</div>
      )}
      {rows?.map((row) => (
        <div
          key={rowKey(row)}
          role="row"
          className={`grid min-w-0 gap-2 border-b border-[var(--line)] px-4 py-4 last:border-0 ${grid}`}
        >
          {columns.map((column) => (
            <div
              key={column.header}
              role="cell"
              className={
                column.kind === "title"
                  ? "min-w-0 break-words text-sm font-semibold text-[var(--ink)]"
                  : column.kind === "actions"
                    ? "flex min-w-0 flex-wrap gap-2 pt-2 md:pt-0 [&>*]:max-md:w-full"
                    : "min-w-0 break-words text-sm text-[var(--ink-secondary)]"
              }
            >
              {column.kind !== "title" && column.kind !== "actions" && (
                <span className="md:hidden">{column.header} · </span>
              )}
              {column.cell(row)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
