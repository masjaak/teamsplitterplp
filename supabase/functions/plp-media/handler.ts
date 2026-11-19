type MediaEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_EXPECTED_BUCKET?: string;
};

type PublicMedia = {
  r2_bucket: string;
  r2_object_key: string;
  mime_type: string;
  byte_count: number;
};

type HandlerOptions = {
  env: MediaEnv;
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  fetcher?: typeof fetch;
  now?: () => Date;
};

const allowedBuckets = new Set(["plp-media-dev", "plp-media-prod"]);
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const publicIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const projectByBucket: Record<string, string> = {
  "plp-media-dev": "https://rlbyswuwtbhssbicgeao.supabase.co",
  "plp-media-prod": "https://suvtgnqkjbafvaqcnpes.supabase.co",
};
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

const encoder = new TextEncoder();

function encode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function compareAscii(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

async function hmac(key: Uint8Array, value: string): Promise<Uint8Array> {
  const rawKey = new ArrayBuffer(key.byteLength);
  new Uint8Array(rawKey).set(key);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(value)));
}

async function sha256(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

export async function presignR2GetUrl(args: {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  objectKey: string;
  now?: Date;
}): Promise<string> {
  if (!/^[a-f0-9]{32}$/i.test(args.accountId) ||
      !/^[a-f0-9]{32}$/i.test(args.accessKeyId) ||
      !/^[a-f0-9]{64}$/i.test(args.secretAccessKey) ||
      !allowedBuckets.has(args.bucket) ||
      !/^convex\/[A-Za-z0-9_-]{1,128}$/.test(args.objectKey)) {
    throw new Error("R2 signing configuration invalid");
  }

  const now = args.now ?? new Date();
  if (!Number.isFinite(now.getTime())) throw new Error("R2 signing date invalid");
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";
  const host = `${args.bucket}.${args.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${args.objectKey.split("/").map(encode).join("/")}`;
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const entries: Array<[string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Content-Sha256", "UNSIGNED-PAYLOAD"],
    ["X-Amz-Credential", `${args.accessKeyId}/${scope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", "60"],
    ["X-Amz-SignedHeaders", "host"],
  ];
  const query = entries
    .map(([key, value]) => [encode(key), encode(value)] as const)
    .sort(([leftKey, leftValue], [rightKey, rightValue]) =>
      compareAscii(leftKey, rightKey) || compareAscii(leftValue, rightValue),
    )
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  const canonicalRequest = [
    "GET",
    canonicalUri,
    query,
    `host:${host}\n`,
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    await sha256(canonicalRequest),
  ].join("\n");
  const keyDate = await hmac(encoder.encode(`AWS4${args.secretAccessKey}`), dateStamp);
  const keyRegion = await hmac(keyDate, region);
  const keyService = await hmac(keyRegion, service);
  const keySigning = await hmac(keyService, "aws4_request");
  const signature = hex(await hmac(keySigning, stringToSign));

  return `https://${host}${canonicalUri}?${query}&X-Amz-Signature=${signature}`;
}

function mediaConfig(env: MediaEnv) {
  const bucket = env.R2_EXPECTED_BUCKET;
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/$/, "");
  if (
    !bucket ||
    !allowedBuckets.has(bucket) ||
    supabaseUrl !== projectByBucket[bucket] ||
    !env.SUPABASE_SERVICE_ROLE_KEY ||
    !env.CLOUDFLARE_ACCOUNT_ID ||
    !env.R2_ACCESS_KEY_ID ||
    !env.R2_SECRET_ACCESS_KEY
  ) {
    return null;
  }

  return {
    bucket,
    supabaseUrl,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  };
}

function jsonError(status: number, message: string): Response {
  return Response.json({ error: message }, {
    status,
    headers: { ...corsHeaders, "Cache-Control": "no-store" },
  });
}

function publicMediaResult(value: unknown, bucket: string): PublicMedia | null {
  if (!value || Array.isArray(value) || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    row.r2_bucket !== bucket ||
    typeof row.r2_object_key !== "string" ||
    !/^convex\/[A-Za-z0-9_-]{1,128}$/.test(row.r2_object_key) ||
    typeof row.mime_type !== "string" ||
    !allowedTypes.has(row.mime_type) ||
    typeof row.byte_count !== "number" ||
    !Number.isSafeInteger(row.byte_count) ||
    row.byte_count <= 0
  ) {
    return null;
  }
  return row as PublicMedia;
}

export function createMediaHandler(options: HandlerOptions): (request: Request) => Promise<Response> {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());

  return async (request) => {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "GET") return jsonError(405, "Method not allowed");
    const url = new URL(request.url);
    const publicId = url.searchParams.get("publicId");
    if (
      url.searchParams.size !== 1 ||
      !publicId ||
      !publicIdPattern.test(publicId)
    ) {
      return jsonError(400, "Invalid media request");
    }

    const config = mediaConfig(options.env);
    if (!config) return jsonError(503, "Media service unavailable");

    let metadata: PublicMedia | null;
    try {
      metadata = publicMediaResult(
        await options.rpc("plp_media_public_lookup_v1", {
          p_public_media_id: publicId,
          p_bucket: config.bucket,
        }),
        config.bucket,
      );
    } catch {
      return jsonError(503, "Media service unavailable");
    }
    if (!metadata) return jsonError(404, "Media not found");

    try {
      const url = await presignR2GetUrl({
        accountId: config.accountId,
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
        bucket: config.bucket,
        objectKey: metadata.r2_object_key,
        now: now(),
      });
      const object = await fetcher(url, { method: "GET" });
      if (object.status === 404) return jsonError(404, "Media not found");
      if (!object.ok || !object.body) return jsonError(502, "Media unavailable");
      const contentLength = object.headers.get("content-length");
      if (!contentLength || !/^\d+$/.test(contentLength) || Number(contentLength) !== metadata.byte_count) {
        await object.body.cancel();
        return jsonError(502, "Media unavailable");
      }

      const headers = new Headers({
        ...corsHeaders,
        "Cache-Control": "public, max-age=300, s-maxage=3600",
        "Content-Disposition": "inline",
        "Content-Type": metadata.mime_type,
        "X-Content-Type-Options": "nosniff",
      });
      const etag = object.headers.get("etag");
      if (etag) headers.set("ETag", etag);
      headers.set("Content-Length", contentLength);
      return new Response(object.body, { status: 200, headers });
    } catch {
      return jsonError(502, "Media unavailable");
    }
  };
}
