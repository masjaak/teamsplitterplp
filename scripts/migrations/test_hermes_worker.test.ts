import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHermesWorkerHandler } from "../../supabase/functions/plp-hermes-worker/handler";

const workerMigration = readFileSync(
  fileURLToPath(new URL("../../supabase/migrations/20261119132258_plp_hermes_worker_runtime.sql", import.meta.url)),
  "utf8",
);
const supabaseConfig = readFileSync(
  fileURLToPath(new URL("../../supabase/config.toml", import.meta.url)),
  "utf8",
);
const workerHandlerSource = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/plp-hermes-worker/handler.ts", import.meta.url)),
  "utf8",
);

const job = {
  id: "job-1",
  agentId: "plp-hermes",
  eventType: "member_pending_review",
  featureKey: "admin_bridge",
  dedupeKey: "review:profile-1:attempt-1",
  target: "admin_group",
  payload: { displayName: "Synthetic Member", deepLink: "/admin/review" },
  status: "processing",
  attemptCount: 1,
  leaseToken: "lease-1",
};
const secret = "s".repeat(32);

function request(body: unknown, token = secret) {
  return new Request("https://worker.example/run", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

describe("PLP Hermes worker staging contract", () => {
  it("disables Supabase JWT preverification only for this custom-secret worker", () => {
    expect(supabaseConfig).toContain("[functions.plp-admin]\n# Custom opaque admin sessions and password verification, independent of Clerk.\nverify_jwt = false");
    expect(supabaseConfig).toMatch(/\[functions\.plp-hermes-worker\]\s*\nverify_jwt = false/);
    expect(workerHandlerSource).toContain("options.secret.length < 32");
    expect(workerHandlerSource).toContain("sameSecret(authorization.slice(7), options.secret)");
    expect(workerHandlerSource).toContain('return reply({ error: "Unauthorized" }, 401)');
  });

  it("keeps the durable queue private and the global dispatcher fail-closed", () => {
    expect(workerMigration).toContain("UNIQUE (agent_id,dedupe_key)");
    expect(workerMigration).toContain("FOR UPDATE SKIP LOCKED");
    expect(workerMigration).toContain("interval '90 seconds'");
    expect(workerMigration).toContain("max_attempts");
    expect(workerMigration).toContain("FROM plp_migration.cutover_gates g");
    expect(workerMigration).toContain("REVOKE ALL ON plp_ops.hermes_worker_queue FROM PUBLIC,anon,authenticated,service_role");
    expect(workerMigration).toContain("REVOKE ALL ON plp_ops.hermes_worker_attempts FROM PUBLIC,anon,authenticated,service_role");
    expect(workerMigration).not.toMatch(/UPDATE\s+plp_ops\.dispatcher_control/i);
  });

  it("requires the scheduler secret and valid method before touching the queue", async () => {
    const rpc = vi.fn();
    const handler = createHermesWorkerHandler({
      secret,
      workerId: "staging-worker",
      rpc,
      transport: vi.fn(),
    });

    expect((await handler(request({ agentId: "plp-hermes" }, "wrong"))).status).toBe(401);
    expect((await handler(new Request("https://worker.example/run", { method: "GET" }))).status).toBe(405);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed if the server secret is weak or the transport is absent", async () => {
    const rpc = vi.fn();
    const noSecret = createHermesWorkerHandler({
      secret: "",
      workerId: "staging-worker",
      rpc,
      transport: vi.fn(),
    });
    const noTransport = createHermesWorkerHandler({
      secret,
      workerId: "staging-worker",
      rpc,
    });

    expect((await noSecret(request({ agentId: "plp-hermes" }))).status).toBe(503);
    expect((await noTransport(request({ agentId: "plp-hermes" }))).status).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses to claim work while the database dispatcher fence is OFF", async () => {
    const rpc = vi.fn(async () => ({ enabled: false, jobs: [] }));
    const transport = vi.fn();
    const handler = createHermesWorkerHandler({
      secret,
      workerId: "staging-worker",
      rpc,
      transport,
    });

    const response = await handler(request({ agentId: "plp-hermes", limit: 5 }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "disabled", claimed: 0 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(transport).not.toHaveBeenCalled();
  });

  it("sends a leased message with its stable idempotency key, then acknowledges the receipt", async () => {
    const rpc = vi.fn(async (name: string) =>
      name === "plp_hermes_worker_claim_v1"
        ? { enabled: true, jobs: [job] }
        : { status: "delivered" },
    );
    const transport = vi.fn(async () => ({
      status: "delivered" as const,
      deliveryReference: "synthetic-message-1",
    }));
    const handler = createHermesWorkerHandler({
      secret,
      workerId: "staging-worker",
      rpc,
      transport,
    });

    const response = await handler(request({ agentId: "plp-hermes", limit: 1 }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "complete", claimed: 1, delivered: 1 });
    const providerKey = transport.mock.calls[0][1].idempotencyKey;
    expect(providerKey).toMatch(/^plp_[a-f0-9]{64}$/);
    expect(providerKey).not.toContain(job.dedupeKey);
    expect(transport).toHaveBeenCalledWith(job, { idempotencyKey: providerKey });
    expect(rpc).toHaveBeenLastCalledWith("plp_hermes_worker_ack_v1", {
      p_job_id: job.id,
      p_lease_token: job.leaseToken,
      p_outcome: "delivered",
      p_delivery_reference: "synthetic-message-1",
      p_error_code: null,
      p_error_summary: null,
      p_retryable: false,
    });
  });

  it("acknowledges confirmed temporary failures for bounded retry", async () => {
    const rpc = vi.fn(async (name: string) =>
      name === "plp_hermes_worker_claim_v1"
        ? { enabled: true, jobs: [job] }
        : { status: "retry" },
    );
    const transport = vi.fn(async () => ({
      status: "retryable" as const,
      errorCode: "gateway_unavailable",
      errorSummary: "temporary",
    }));
    const handler = createHermesWorkerHandler({
      secret,
      workerId: "staging-worker",
      rpc,
      transport,
    });

    const response = await handler(request({ agentId: "plp-hermes" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ retrying: 1 });
    expect(rpc).toHaveBeenLastCalledWith("plp_hermes_worker_ack_v1", expect.objectContaining({
      p_outcome: "failed",
      p_retryable: true,
      p_error_code: "gateway_unavailable",
    }));
  });

  it("dead-letters permanent poison messages without returning provider details", async () => {
    const rpc = vi.fn(async (name: string) =>
      name === "plp_hermes_worker_claim_v1"
        ? { enabled: true, jobs: [job] }
        : { status: "dead_letter" },
    );
    const transport = vi.fn(async () => ({
      status: "permanent" as const,
      errorCode: "invalid_destination",
      errorSummary: "private recipient detail",
    }));
    const handler = createHermesWorkerHandler({
      secret,
      workerId: "staging-worker",
      rpc,
      transport,
    });

    const response = await handler(request({ agentId: "plp-hermes" }));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain('"deadLettered":1');
    expect(body).not.toContain("private recipient detail");
    expect(rpc).toHaveBeenLastCalledWith("plp_hermes_worker_ack_v1", expect.objectContaining({
      p_outcome: "failed",
      p_retryable: false,
      p_error_code: "invalid_destination",
    }));
  });

  it("leaves unknown transport outcomes leased and reuses the same external key on retry", async () => {
    const rpc = vi.fn(async (name: string) =>
      name === "plp_hermes_worker_claim_v1"
        ? { enabled: true, jobs: [job] }
        : { status: "delivered" },
    );
    const seenKeys = new Set<string>();
    const transport = vi.fn(async (_event, { idempotencyKey }: { idempotencyKey: string }) => {
      if (seenKeys.has(idempotencyKey)) {
        return { status: "delivered" as const, deliveryReference: "same-synthetic-receipt" };
      }
      seenKeys.add(idempotencyKey);
      throw new Error("transport timed out after request was accepted");
    });
    const handler = createHermesWorkerHandler({
      secret,
      workerId: "staging-worker",
      rpc,
      transport,
    });

    const first = await handler(request({ agentId: "plp-hermes" }));
    expect(await first.json()).toMatchObject({ unknown: 1 });
    expect(rpc).toHaveBeenCalledTimes(1);
    rpc.mockImplementation(async (name: string) => {
      if (name === "plp_hermes_worker_claim_v1") {
        return { enabled: true, jobs: [{ ...job, attemptCount: 2, leaseToken: "lease-2" }] };
      }
      return { status: "delivered" };
    });
    const second = await handler(request({ agentId: "plp-hermes" }));

    expect(await second.json()).toMatchObject({ delivered: 1 });
    const [firstKey, secondKey] = transport.mock.calls.map((call) => call[1].idempotencyKey);
    expect(firstKey).toMatch(/^plp_[a-f0-9]{64}$/);
    expect(secondKey).toBe(firstKey);
    expect(firstKey).not.toContain(job.dedupeKey);
  });

  it("treats malformed successful transport responses as unknown, never as poison", async () => {
    const rpc = vi.fn(async (name: string) =>
      name === "plp_hermes_worker_claim_v1"
        ? { enabled: true, jobs: [job] }
        : { status: "dead_letter" },
    );
    const transport = vi.fn(async () => ({
      status: "delivered" as const,
      deliveryReference: "",
    }));
    const handler = createHermesWorkerHandler({
      secret,
      workerId: "staging-worker",
      rpc,
      transport,
    });

    const response = await handler(request({ agentId: "plp-hermes" }));

    expect(await response.json()).toMatchObject({ unknown: 1, deadLettered: 0 });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed agents, limits, and oversized request bodies before claiming", async () => {
    const rpc = vi.fn();
    const handler = createHermesWorkerHandler({
      secret,
      workerId: "staging-worker",
      rpc,
      transport: vi.fn(),
    });

    expect((await handler(request({ agentId: "unknown" }))).status).toBe(400);
    expect((await handler(request({ agentId: "plp-hermes", limit: 21 }))).status).toBe(400);
    const oversized = new Request("https://worker.example/run", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      body: "x".repeat(5000),
    });
    expect((await handler(oversized)).status).toBe(413);

    let canceled = false;
    const chunks = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < 8; i++) controller.enqueue(new Uint8Array(1024));
        controller.close();
      },
      cancel() {
        canceled = true;
      },
    });
    const streamed = new Request("https://worker.example/run", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      body: chunks,
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    expect((await handler(streamed)).status).toBe(413);
    expect(canceled).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });
});
