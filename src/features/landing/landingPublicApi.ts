export type LandingPublicApiEnvironment = {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
};

const PROD_SUPABASE = "https://suvtgnqkjbafvaqcnpes.supabase.co";
const DEV_SUPABASE = "https://rlbyswuwtbhssbicgeao.supabase.co";

export function landingPublicApiConfig(env: LandingPublicApiEnvironment) {
  const target =
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "production"
      ? PROD_SUPABASE
      : env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging"
        ? DEV_SUPABASE
        : null;
  if (!target || env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== target) return null;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) return null;
  return { url: `${target}/rest/v1/rpc/plp_public_landing_summary_v1`, key };
}
