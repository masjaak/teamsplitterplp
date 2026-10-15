type RouteOptions = { to?: string; search?: Record<string, unknown> };

export type LinkProps = {
  to?: string;
  params?: Record<string, string>;
  search?: Record<string, unknown>;
};

export function fixtureUrl(to = "", search?: Record<string, unknown>) {
  const scene = to.endsWith("/new")
    ? "wizard"
    : to === "/admin/tournaments"
      ? "list"
      : to.includes("bracket")
        ? "bracket"
        : "detail";
  const query = new URLSearchParams({ scene, tab: String(search?.tab ?? "overview") });
  return `/?${query}`;
}

export function useNavigate() {
  return async (options: RouteOptions) => {
    window.location.assign(fixtureUrl(options.to, options.search));
  };
}

export function useRouter() {
  return { navigate: useNavigate(), invalidate: async () => undefined };
}

export function useLocation() {
  return { pathname: "/admin/tournaments" };
}
