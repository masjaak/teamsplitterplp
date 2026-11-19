import { createMediaHandler } from "./handler.ts";

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

const env = {
  SUPABASE_URL: Deno.env.get("SUPABASE_URL"),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  CLOUDFLARE_ACCOUNT_ID: Deno.env.get("CLOUDFLARE_ACCOUNT_ID"),
  R2_ACCESS_KEY_ID: Deno.env.get("R2_ACCESS_KEY_ID"),
  R2_SECRET_ACCESS_KEY: Deno.env.get("R2_SECRET_ACCESS_KEY"),
  R2_EXPECTED_BUCKET: Deno.env.get("R2_EXPECTED_BUCKET"),
};

async function rpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  if (name !== "plp_media_public_lookup_v1" || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Media lookup unavailable");
  }
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      "Accept-Profile": "public",
      "Content-Profile": "public",
    },
    body: JSON.stringify(args),
  });
  if (!response.ok) throw new Error("Media lookup unavailable");
  return await response.json();
}

Deno.serve(createMediaHandler({ env, rpc }));
