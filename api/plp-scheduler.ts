// Private Vercel Schedules target (no public route): runs one scheduler tick, and runTick decides which crons are due.
import process from "node:process";
import { getNeonRuntime } from "../server/neon_runtime.bundle.mjs";

export async function POST(): Promise<Response> {
  const secret = process.env.PLP_SCHEDULER_SECRET;
  if (!secret) return new Response("Scheduler secret is not configured.", { status: 500 });
  const { handler } = await getNeonRuntime();
  return handler(
    new Request("https://pakloginpak.web.id/api/plp-runtime", {
      method: "POST",
      headers: { "content-type": "application/json", "x-plp-scheduler-secret": secret },
      body: JSON.stringify({ kind: "runScheduled" }),
    }),
  );
}
