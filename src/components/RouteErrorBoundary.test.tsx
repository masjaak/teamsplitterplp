import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { RouteErrorBoundary } from "./RouteErrorBoundary";

const rootSource = readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8");

function findElement(
  node: ReactNode,
  predicate: (element: ReactElement) => boolean,
): ReactElement | null {
  if (!isValidElement(node)) return null;
  if (predicate(node)) return node;

  const props = node.props as { children?: ReactNode };
  for (const child of Children.toArray(props.children)) {
    const match = findElement(child, predicate);
    if (match) return match;
  }
  return null;
}

function textContent(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!isValidElement(node)) return "";
  return Children.toArray((node.props as { children?: ReactNode }).children)
    .map(textContent)
    .join(" ");
}

describe("RouteErrorBoundary route recovery", () => {
  it("keys every root route boundary by pathname", () => {
    const tags = rootSource.match(/<RouteErrorBoundary(?:\s+key=\{pathname\})?>/g) ?? [];

    expect(tags).toHaveLength(8);
    expect(tags.every((tag) => tag === "<RouteErrorBoundary key={pathname}>")).toBe(true);
  });

  it("keeps the same route key stable and changes it for a different pathname", () => {
    const routeAFirst = createElement(RouteErrorBoundary, { key: "/route-a", children: null });
    const routeAAgain = createElement(RouteErrorBoundary, { key: "/route-a", children: null });
    const routeB = createElement(RouteErrorBoundary, { key: "/route-b", children: null });

    expect(routeAFirst.key).toBe(routeAAgain.key);
    expect(routeB.key).not.toBe(routeAFirst.key);
  });

  it("shows a local retry and SPA Home option without exposing error details", () => {
    const boundary = new RouteErrorBoundary({ children: null, label: "Halaman Room" });
    boundary.state = { hasError: true };
    const fallback = boundary.render();
    const copy = textContent(fallback).replace(/\s+/g, " ").trim();

    expect(copy).toContain("Halaman Room lagi ada kendala");
    expect(copy).toContain("Coba Lagi");
    expect(copy).toContain("Kembali ke Home");
    expect(copy).not.toContain("j97-secret-profile-id");
    expect(copy).not.toContain("ConvexError");

    const homeLink = findElement(
      fallback,
      (element) => (element.props as { to?: string }).to === "/home",
    );
    expect(homeLink).not.toBeNull();
  });

  it("retries the same route by clearing only the local error flag", () => {
    const boundary = new RouteErrorBoundary({ children: null });
    boundary.state = { hasError: true };
    const setState = vi.fn();
    boundary.setState = setState as unknown as typeof boundary.setState;

    const retryButton = findElement(
      boundary.render(),
      (element) => element.type === "button" && textContent(element).includes("Coba Lagi"),
    );
    expect(retryButton).not.toBeNull();
    (retryButton?.props as { onClick: () => void }).onClick();

    expect(setState).toHaveBeenCalledTimes(1);
    expect(setState).toHaveBeenCalledWith({ hasError: false });
  });
});
