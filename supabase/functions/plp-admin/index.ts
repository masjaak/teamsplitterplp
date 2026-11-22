import { AdminRpcError, createAdminHandler } from "./handler.ts";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

// Own credential/session verification is implemented in the handler and SQL.
// This first runtime is explicitly DEV-only until the full cutover gates pass.
const expectedUrl = "https://rlbyswuwtbhssbicgeao.supabase.co";
const publicReviewErrors: Record<string, string> = {
  public_review_user_blocked:
    "User ini sedang diblokir. Buka blokir user dulu sebelum moderasi review.",
  public_review_security_flagged: "Review ini terdeteksi berisiko dan tidak bisa di-approve.",
  public_review_not_eligible: "Hanya review approved yang boleh ditampilkan.",
  public_review_role_invalid: "Role label tidak valid.",
  merch_ordering_not_ready: "Lengkapi kesiapan katalog sebelum membuka permintaan pesanan.",
  merch_ordering_settings_missing: "Pengaturan katalog merch belum tersedia.",
};
const url = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (url !== expectedUrl || !serviceKey) throw new Error("PLP DEV backend binding required.");

Deno.serve(
  createAdminHandler(async (name, args) => {
    const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const error = await response.json();
      if (error.code === "42501")
        throw new AdminRpcError(
          {
            code: error.message.startsWith("ADMIN_") ? error.message : "ADMIN_RBAC_FORBIDDEN",
            message: "Akses admin ditolak.",
          },
          403,
        );
      if (error.code === "P0001") {
        throw new AdminRpcError(
          { message: publicReviewErrors[error.message] ?? error.message },
          400,
        );
      }
      throw new Error("Admin persistence unavailable.");
    }
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }),
);
