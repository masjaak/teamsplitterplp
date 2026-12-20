import { useState } from "react";
import { useAuth } from "@clerk/tanstack-react-start";

const HUB_ORIGIN = "https://plp-hub.pakloginpak.workers.dev";
const FALLBACK = "Belum bisa membuat link ke PLP HUB. Coba lagi sebentar.";

/** Backup path when the Google email differs: a 10-minute signed link for this account's member_id. */
export function HubLinkButton() {
  const { getToken } = useAuth();
  const [state, setState] = useState<"idle" | "loading">("idle");
  const [error, setError] = useState("");

  const connect = async () => {
    setState("loading");
    setError("");
    try {
      const token = await getToken({ template: "convex" });
      if (!token) throw new Error("Sesi login habis. Masuk lagi dulu.");
      const response = await fetch("/api/hub/link", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok) throw new Error(body.error || FALLBACK);
      if (!body.url || new URL(body.url).origin !== HUB_ORIGIN) throw new Error(FALLBACK);
      window.location.assign(body.url);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : FALLBACK);
      setState("idle");
    }
  };

  return (
    <div className="plp-m-section plp-m-section--tight">
      <button
        type="button"
        onClick={connect}
        disabled={state === "loading"}
        className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
      >
        {state === "loading" ? "Menyiapkan link…" : "Hubungkan ke PLP HUB"}
      </button>
      <p className="plp-m-slide-meta">
        Pakai ini kalau email Google di PLP HUB beda dengan email di sini. Link berlaku 10 menit.
      </p>
      {error ? (
        <p role="alert" className="plp-m-slide-meta">
          {error}
        </p>
      ) : null}
    </div>
  );
}
