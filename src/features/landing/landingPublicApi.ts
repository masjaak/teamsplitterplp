export type LandingPublicApiEnvironment = {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
};

const PROD_SUPABASE = "https://suvtgnqkjbafvaqcnpes.supabase.co";
const DEV_SUPABASE = "https://rlbyswuwtbhssbicgeao.supabase.co";

import { useEffect, useState } from "react";
import type { Distribution } from "./landingTypes";

export type PublicRpc = "plp_public_landing_summary_v1" | "plp_public_tournament_list_v1";

export function landingPublicApiConfig(env: LandingPublicApiEnvironment) {
  return publicRpcConfig(env, "plp_public_landing_summary_v1");
}

export function publicRpcConfig(env: LandingPublicApiEnvironment, rpc: PublicRpc) {
  const target =
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "production"
      ? PROD_SUPABASE
      : env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging"
        ? DEV_SUPABASE
        : null;
  if (!target || env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== target) return null;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) return null;
  return { url: `${target}/rest/v1/rpc/${rpc}`, key };
}

/** Same anonymous plp-runtime query /map and /distribution-map use: one census contract for all maps. */
export function landingDistributionConfig(env: LandingPublicApiEnvironment) {
  const rpc = publicRpcConfig(env, "plp_public_landing_summary_v1");
  if (!rpc) return null;
  return {
    url: rpc.url.replace(/\/rest\/v1\/rpc\/.*$/, "/functions/v1/plp-runtime"),
    key: rpc.key,
    body: '{"kind":"query","path":"memberDirectory:getLiveMemberDistribution","args":{}}',
  };
}

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** Trust boundary: keep only aggregate fields; never forward member-level data. */
export function parseLiveDistribution(body: unknown): Distribution | null {
  if (!body || typeof body !== "object") return null;
  const { status, value } = body as { status?: unknown; value?: unknown };
  if (status !== "success" || !value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!finite(v.totalMembers) || !finite(v.totalCities) || !finite(v.totalProvinces)) return null;
  const cities = (Array.isArray(v.cities) ? v.cities : []).flatMap((raw) => {
    const c = raw as Record<string, unknown>;
    if (typeof c?.city !== "string" || !finite(c.count) || !finite(c.lat) || !finite(c.lng))
      return [];
    const province = typeof c.province === "string" ? c.province : "";
    return [
      {
        city: c.city,
        province,
        count: c.count,
        lat: c.lat,
        lng: c.lng,
        members: [],
        resolved: true,
      },
    ];
  });
  return {
    totalMembers: v.totalMembers,
    totalClaimed: 0,
    totalCities: v.totalCities,
    totalProvinces: v.totalProvinces,
    ...(finite(v.verifiedMemberCount) ? { verifiedMemberCount: v.verifiedMemberCount } : {}),
    ...(finite(v.generatedAt) ? { generatedAt: v.generatedAt } : {}),
    cities,
  };
}

/** Anonymous read of a sanitized public RPC. `error` stays true until a read succeeds. */
export function usePublicRpc<T>(rpc: PublicRpc): { data: T | undefined; error: boolean } {
  const [state, setState] = useState<{ data: T | undefined; error: boolean }>({
    data: undefined,
    error: false,
  });
  useEffect(() => {
    const config = publicRpcConfig(
      {
        VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT,
      },
      rpc,
    );
    if (!config) {
      setState({ data: undefined, error: true });
      return;
    }
    const controller = new AbortController();
    fetch(config.url, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: config.key },
      body: "{}",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`${rpc} unavailable`);
        setState({ data: (await response.json()) as T, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ data: undefined, error: true });
      });
    return () => controller.abort();
  }, [rpc]);
  return state;
}
