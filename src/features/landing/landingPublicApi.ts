export type LandingPublicApiEnvironment = {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
};

const PROD_SUPABASE = "https://suvtgnqkjbafvaqcnpes.supabase.co";
const DEV_SUPABASE = "https://rlbyswuwtbhssbicgeao.supabase.co";

import { useEffect, useState } from "react";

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
