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
    // 8 = 7 pre-existing route/outlet boundaries + 1 wrapped around
    // SignedInWithProfileGate (added so a transient canonical-profile query
    // error is a recoverable card, never a full-app crash or a redirect to
    // the registration form).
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
    boundary.state = { hasError: true, retryKey: 0 };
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
    boundary.state = { hasError: true, retryKey: 0 };
    const setState = vi.fn();
    boundary.setState = setState as unknown as typeof boundary.setState;

    const retryButton = findElement(
      boundary.render(),
      (element) => element.type === "button" && textContent(element).includes("Coba Lagi"),
    );
    expect(retryButton).not.toBeNull();
    (retryButton?.props as { onClick: () => void }).onClick();

    expect(setState).toHaveBeenCalledTimes(1);
    expect(setState).toHaveBeenCalledTimes(1);
  });

  it("lets a local fallback own retry without exposing the caught error", () => {
    const fallback = vi.fn((retry: () => void) =>
      createElement("button", { onClick: retry }, "Coba Lagi"),
    );
    const boundary = new RouteErrorBoundary({ children: null, fallback });
    boundary.state = { hasError: true, retryKey: 2 };

    const rendered = boundary.render();

    expect(fallback).toHaveBeenCalledTimes(1);
    expect(fallback).toHaveBeenCalledWith(expect.any(Function));
    expect(textContent(rendered)).toBe("Coba Lagi");
  });

  it("increments one retry key and ignores a retry after the error is cleared", () => {
    const boundary = new RouteErrorBoundary({ children: null });
    boundary.state = { hasError: true, retryKey: 0 };
    boundary.setState = ((update: unknown) => {
      const patch = typeof update === "function" ? update(boundary.state, boundary.props) : update;
      boundary.state = { ...boundary.state, ...(patch as object) };
    }) as typeof boundary.setState;

    const retry = (
      findElement(
        boundary.render(),
        (element) => element.type === "button" && textContent(element).includes("Coba Lagi"),
      )?.props as { onClick: () => void }
    ).onClick;
    retry();
    retry();

    expect(boundary.state).toEqual({ hasError: false, retryKey: 1 });
  });
});
