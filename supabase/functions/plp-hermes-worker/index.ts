import { createHermesWorkerHandler } from "./handler.ts";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

const DEV_URL = "https://rlbyswuwtbhssbicgeao.supabase.co";
const url = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const workerSecret = Deno.env.get("PLP_HERMES_WORKER_SECRET") ?? "";
const workerId = Deno.env.get("PLP_HERMES_WORKER_ID") ?? "";
const transportUrl = Deno.env.get("PLP_HERMES_TRANSPORT_URL");
const transportHost = Deno.env.get("PLP_HERMES_TRANSPORT_HOST")?.toLowerCase();
const transportSecret = Deno.env.get("PLP_HERMES_TRANSPORT_SECRET");

if (url !== DEV_URL || !serviceKey) throw new Error("PLP DEV worker binding required.");

const rpc = async (name: string, args: Record<string, unknown>) => {
  const response = await fetch(`${DEV_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("PLP worker queue unavailable");
  return response.json();
};

let transport:
  | ((
      claim: {
        agentId: string;
        eventType: string;
        featureKey: string;
        target: string;
        payload: Record<string, unknown>;
      },
      options: { idempotencyKey: string },
    ) => Promise<
      | { status: "delivered"; deliveryReference: string }
      | { status: "retryable" | "permanent"; errorCode?: string }
      | { status: "unknown" }
    >)
  | undefined;

if (transportUrl && transportHost && transportSecret) {
  const parsed = new URL(transportUrl);
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    parsed.host.toLowerCase() !== transportHost ||
    parsed.hostname.endsWith(".supabase.co")
  ) {
    throw new Error("PLP Hermes transport must use an approved external HTTPS endpoint.");
  }
  transport = async (claim, { idempotencyKey }) => {
    const response = await fetch(parsed, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${transportSecret}`,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        agentId: claim.agentId,
        eventType: claim.eventType,
        featureKey: claim.featureKey,
        target: claim.target,
        payload: claim.payload,
        idempotencyKey,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    let result: unknown;
    try {
      result = await response.json();
    } catch {
      return { status: "unknown" };
    }
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      return { status: "unknown" };
    }
    const body = result as Record<string, unknown>;
    if (
      response.ok &&
      body.status === "delivered" &&
      typeof body.messageId === "string" &&
      body.messageId.length > 0
    ) {
      return { status: "delivered", deliveryReference: body.messageId };
    }
    if (!response.ok && body.status === "retryable") {
      return { status: "retryable", errorCode: typeof body.code === "string" ? body.code : undefined };
    }
    if (!response.ok && body.status === "permanent") {
      return { status: "permanent", errorCode: typeof body.code === "string" ? body.code : undefined };
    }
    return { status: "unknown" };
  };
}

Deno.serve(
  createHermesWorkerHandler({
    secret: workerSecret,
    workerId,
    rpc,
    transport,
  }),
);
