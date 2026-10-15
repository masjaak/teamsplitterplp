import type { AnchorHTMLAttributes } from "react";
import { fixtureUrl, type LinkProps } from "./fixture-router-runtime";

type FixtureLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> &
  LinkProps & {
    activeProps?: unknown;
    inactiveProps?: unknown;
    preload?: unknown;
  };

export function Link({
  to,
  search,
  params: _params,
  activeProps: _activeProps,
  inactiveProps: _inactiveProps,
  preload: _preload,
  children,
  ...props
}: FixtureLinkProps) {
  return (
    <a {...props} href={fixtureUrl(to, search)}>
      {children}
    </a>
  );
}
