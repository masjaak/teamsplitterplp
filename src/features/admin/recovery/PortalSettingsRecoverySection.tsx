import { useEffect, useState } from "react";
import { callRecoveryAdmin, type RecoveryEnv } from "@/lib/plp-supabase-admin-recovery";

type PortalSettings = {
  _id: string;
  portalStatus?: string | null;
  portalMessage?: string | null;
  portalSubtext?: string | null;
};

const env = import.meta.env as RecoveryEnv;

function isPortalSettings(value: unknown): value is PortalSettings {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>)._id === "string"
  );
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Layanan settings belum tersedia.";
}

export function PortalSettingsRecoverySection({ adminToken }: { adminToken: string }) {
  const [settings, setSettings] = useState<PortalSettings | null>();
  const [draftMessage, setDraftMessage] = useState("");
  const [draftSubtext, setDraftSubtext] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void callRecoveryAdmin<unknown>(env, "getSettings", {})
      .then((value) => {
        if (!isPortalSettings(value)) throw new Error("Respons settings tidak valid.");
        if (!active) return;
        setSettings(value);
        setDraftMessage(value.portalMessage ?? "");
        setDraftSubtext(value.portalSubtext ?? "");
      })
      .catch((failure) => {
        if (active) {
          setSettings(null);
          setError(errorText(failure));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const portalStatus = settings?.portalStatus === "maintenance" ? "maintenance" : "open";

  async function setPortalStatus(status: "open" | "maintenance") {
    if (!settings) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await callRecoveryAdmin(env, "setPortalStatus", {
        adminToken,
        id: settings._id,
        status,
        ...(status === "maintenance" ? { message: draftMessage, subtext: draftSubtext } : {}),
      });
      const result = await callRecoveryAdmin<unknown>(env, "getSettings", {});
      if (!isPortalSettings(result))
        throw new Error("Settings berhasil dikirim, tetapi readback gagal.");
      setSettings(result);
      setDraftMessage(result.portalMessage ?? "");
      setDraftSubtext(result.portalSubtext ?? "");
      setNotice(status === "maintenance" ? "Portal ditutup." : "Portal dibuka.");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="soft-card mb-6 p-5">
      <h2 className="text-lg font-semibold">Portal global</h2>
      <p className="mt-1 text-sm">
        Status: {portalStatus === "maintenance" ? "Maintenance" : "Open"}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-2 text-sm">
          {notice}
        </p>
      )}
      {!settings && !error && <p className="mt-3 text-sm">Memuat settings…</p>}
      {settings && (
        <>
          <label className="mt-4 block text-sm">
            Pesan maintenance
            <input
              className="soft-input mt-1 w-full"
              maxLength={120}
              value={draftMessage}
              onChange={(event) => setDraftMessage(event.target.value)}
            />
          </label>
          <label className="mt-3 block text-sm">
            Detail maintenance
            <input
              className="soft-input mt-1 w-full"
              maxLength={240}
              value={draftSubtext}
              onChange={(event) => setDraftSubtext(event.target.value)}
            />
          </label>
          <div className="mt-4 flex gap-2">
            {portalStatus === "maintenance" ? (
              <>
                <button
                  className="soft-button-primary"
                  type="button"
                  disabled={busy}
                  onClick={() => void setPortalStatus("open")}
                >
                  Buka Portal
                </button>
                <button
                  className="soft-button-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void setPortalStatus("maintenance")}
                >
                  Update Pesan
                </button>
              </>
            ) : (
              <button
                className="soft-button-primary"
                type="button"
                disabled={busy}
                onClick={() => void setPortalStatus("maintenance")}
              >
                Tutup Portal
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
