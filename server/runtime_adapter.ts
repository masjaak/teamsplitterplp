import type { IncomingMessage, ServerResponse } from "node:http";
import { Buffer } from "node:buffer";

type Handler = (request: Request) => Promise<Response>;
type NodeRequest = IncomingMessage & { body?: unknown };

async function requestBody(req: NodeRequest): Promise<string | undefined> {
  if (req.body !== undefined) return typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  if (req.method === "GET" || req.method === "HEAD") return undefined;
  const chunks: Uint8Array[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk);
  return new TextDecoder().decode(Buffer.concat(chunks));
}

function send(res: ServerResponse, response: Response) {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  return response.arrayBuffer().then((body) => res.end(Buffer.from(body)));
}

export function createRuntimeNodeAdapter(options: {
  databaseUrl: () => string | undefined;
  configurationError?: () => string | undefined;
  runtime: Handler;
}) {
  return async (req: NodeRequest, res: ServerResponse) => {
    const configurationError = options.configurationError?.() ??
      (!options.databaseUrl() ? "Runtime database is not configured." : undefined);
    if (configurationError) {
      return send(res, Response.json(
        { status: "error", errorMessage: configurationError },
        { status: 503 },
      ));
    }
    try {
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
      }
      const host = headers.get("host") ?? "localhost";
      const request = new Request(new URL(req.url ?? "/", "https://" + host), {
        method: req.method ?? "POST",
        headers,
        body: await requestBody(req),
      });
      return await send(res, await options.runtime(request));
    } catch {
      return send(res, Response.json({ status: "error", errorMessage: "Server Error" }, { status: 500 }));
    }
  };
}
