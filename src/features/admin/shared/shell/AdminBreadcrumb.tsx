import { Fragment } from "react";
import { Link } from "@tanstack/react-router";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

export function AdminBreadcrumb({
  currentPath,
  sectionTitle,
  title,
}: {
  currentPath: string;
  sectionTitle: string;
  title: string;
}) {
  const crumbs: { label: string; to?: string }[] = [{ label: "Admin", to: "/admin" }];
  if (currentPath !== "/admin") crumbs.push({ label: sectionTitle, to: currentPath });
  if (title !== sectionTitle) crumbs.push({ label: title });
  crumbs[crumbs.length - 1].to = undefined;

  return (
    <Breadcrumb>
      <BreadcrumbList className="gap-1 text-xs font-semibold text-[var(--ink-muted)] sm:gap-1.5">
        {crumbs.map((crumb, index) => (
          <Fragment key={crumb.label}>
            {index > 0 && <BreadcrumbSeparator />}
            <BreadcrumbItem>
              {crumb.to ? (
                <BreadcrumbLink asChild className="hover:text-[var(--ink)]">
                  <Link to={crumb.to}>{crumb.label}</Link>
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage className="font-semibold text-[var(--ink-secondary)]">
                  {crumb.label}
                </BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
