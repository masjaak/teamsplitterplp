const AGENTS = new Set(["plp-hermes", "plp-guardian"]);
const MAX_BODY_BYTES = 4096;
const MAX_BATCH_SIZE = 20;

type Claim = {
  id: string;
  agentId: string;
  eventType: string;
  featureKey: string;
  dedupeKey: string;
  target: string;
  payload: Record<string, unknown>;
  status: "processing";
  attemptCount: number;
  leaseToken: string;
};

type SendResult =
  | { status: "delivered"; deliveryReference: string }
  | { status: "retryable" | "permanent"; errorCode?: string }
  | { status: "unknown" };

type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;
type Transport = (claim: Claim, options: { idempotencyKey: string }) => Promise<SendResult>;

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function sameSecret(left: string, right: string) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let mismatch = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    mismatch |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return mismatch === 0;
}

function isClaim(value: unknown, agentId: string): value is Claim {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    row.id.length > 0 &&
    row.agentId === agentId &&
    typeof row.eventType === "string" &&
    row.eventType.length > 0 &&
    typeof row.featureKey === "string" &&
    /^[a-z][a-z0-9_]{0,79}$/.test(row.featureKey) &&
    typeof row.dedupeKey === "string" &&
    row.dedupeKey.length > 0 &&
    row.dedupeKey.length <= 256 &&
    typeof row.target === "string" &&
    row.target.length > 0 &&
    row.status === "processing" &&
    Number.isInteger(row.attemptCount) &&
    typeof row.leaseToken === "string" &&
    row.leaseToken.length > 0 &&
    !!row.payload &&
    typeof row.payload === "object" &&
    !Array.isArray(row.payload)
  );
}

function safeErrorCode(value: unknown) {
  return typeof value === "string" && /^[a-z0-9_:-]{1,80}$/i.test(value)
    ? value.toLowerCase()
    : "delivery_failed";
}

async function buildIdempotencyKey(agentId: string, dedupeKey: string) {
  const bytes = new TextEncoder().encode(`${agentId}:\0${dedupeKey}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(digest, (value) => value.toString(16).padStart(2, "0")).join("");
  return `plp_${hex}`;
}

export function createHermesWorkerHandler(options: {
  secret: string;
  workerId: string;
  rpc: Rpc;
  transport?: Transport;
}) {
  return async (request: Request) => {
    if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);
    if (
      options.secret.length < 32 ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(options.workerId)
    ) {
      return reply({ error: "Worker is not configured" }, 503);
    }

    const authorization = request.headers.get("Authorization") ?? "";
    if (!authorization.startsWith("Bearer ") || !sameSecret(authorization.slice(7), options.secret)) {
      return reply({ error: "Unauthorized" }, 401);
    }
    if (!options.transport) return reply({ error: "Hermes transport is not configured" }, 503);

    const declaredLength = Number(request.headers.get("Content-Length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return reply({ error: "Request body too large" }, 413);
    }
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: "Invalid JSON" }, 400);
    let bodyText = "";
    let bodyBytes = 0;
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          bodyText += decoder.decode();
          break;
        }
        bodyBytes += value.byteLength;
        if (bodyBytes > MAX_BODY_BYTES) {
          await reader.cancel();
          return reply({ error: "Request body too large" }, 413);
        }
        bodyText += decoder.decode(value, { stream: true });
      }
    } catch {
      return reply({ error: "Invalid request body" }, 400);
    } finally {
      reader.releaseLock();
    }

    let body: unknown;
    try {
      body = JSON.parse(bodyText);
    } catch {
      return reply({ error: "Invalid JSON" }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return reply({ error: "Invalid request" }, 400);
    }
    const input = body as Record<string, unknown>;
    const agentId = input.agentId;
    const limit = input.limit ?? 10;
    if (
      typeof agentId !== "string" ||
      !AGENTS.has(agentId) ||
      !Number.isInteger(limit) ||
      Number(limit) < 1 ||
      Number(limit) > MAX_BATCH_SIZE
    ) {
      return reply({ error: "Invalid worker request" }, 400);
    }

    let claimResult: unknown;
    try {
      claimResult = await options.rpc("plp_hermes_worker_claim_v1", {
        p_agent_id: agentId,
        p_worker_id: options.workerId,
        p_limit: limit,
      });
    } catch {
      return reply({ error: "Queue unavailable" }, 503);
    }
    if (!claimResult || typeof claimResult !== "object" || Array.isArray(claimResult)) {
      return reply({ error: "Invalid queue response" }, 502);
    }

    const claimed = claimResult as { enabled?: unknown; jobs?: unknown };
    if (claimed.enabled !== true) {
      return reply({ status: "disabled", claimed: 0, delivered: 0, retrying: 0, deadLettered: 0, unknown: 0 });
    }
    if (
      !Array.isArray(claimed.jobs) ||
      claimed.jobs.length > Number(limit) ||
      !claimed.jobs.every((row) => isClaim(row, agentId))
    ) {
      return reply({ error: "Invalid claimed jobs" }, 502);
    }

    const counts = {
      claimed: claimed.jobs.length,
      delivered: 0,
      retrying: 0,
      deadLettered: 0,
      suppressed: 0,
      unknown: 0,
    };
    for (const item of claimed.jobs as Claim[]) {
      const idempotencyKey = await buildIdempotencyKey(item.agentId, item.dedupeKey);
      let result: SendResult | undefined;
      try {
        result = await options.transport(item, { idempotencyKey });
      } catch {
        counts.unknown++;
        continue;
      }

      if (
        !result ||
        !["delivered", "retryable", "permanent", "unknown"].includes(result.status) ||
        result.status === "unknown"
      ) {
        counts.unknown++;
        continue;
      }

      if (
        result.status === "delivered" &&
        (typeof result.deliveryReference !== "string" ||
          result.deliveryReference.length === 0 ||
          result.deliveryReference.length > 256)
      ) {
        counts.unknown++;
        continue;
      }

      const deliveryReference = result.status === "delivered" ? result.deliveryReference : null;
      const delivered = deliveryReference !== null;
      const retryable = result.status === "retryable";
      try {
        const ack = await options.rpc("plp_hermes_worker_ack_v1", {
          p_job_id: item.id,
          p_lease_token: item.leaseToken,
          p_outcome: delivered ? "delivered" : "failed",
          p_delivery_reference: deliveryReference,
          p_error_code: delivered ? null : safeErrorCode("errorCode" in result ? result.errorCode : null),
          p_error_summary: delivered ? null : "Transport reported delivery failure",
          p_retryable: !delivered && retryable,
        });
        const status = ack && typeof ack === "object" ? (ack as { status?: unknown }).status : null;
        if (delivered && status === "delivered") counts.delivered++;
        else if (status === "retry") counts.retrying++;
        else if (status === "dead_letter") counts.deadLettered++;
        else if (status === "suppressed") counts.suppressed++;
        else counts.unknown++;
      } catch {
        // A sent message with a lost ack is retried under the same provider idempotency key.
        counts.unknown++;
      }
    }

    return reply({ status: counts.unknown ? "partial" : "complete", ...counts });
  };
}
