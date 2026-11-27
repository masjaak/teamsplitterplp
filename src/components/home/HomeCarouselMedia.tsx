import { CalendarBlank, Crown } from "@phosphor-icons/react/ssr";
import { useState } from "react";

// 16:9 slide media. Missing/broken image → flat inverse/subtle panel with the
// item name (Pen "missing-image" carousel state), never a decorative gradient.
export function HomepageSlideMedia({
  imageUrl,
  mobileImageUrl,
  alt,
  fallbackLabel,
  kind,
}: {
  imageUrl: string | null;
  mobileImageUrl: string | null;
  alt: string;
  fallbackLabel: string;
  kind: "event" | "champion";
}) {
  const [failed, setFailed] = useState(false);

  if (!imageUrl || failed) {
    const Icon = kind === "event" ? CalendarBlank : Crown;
    return (
      <div className="plp-m-slide-fallback" data-kind={kind}>
        <Icon size={28} aria-hidden />
        <p>{fallbackLabel}</p>
      </div>
    );
  }

  return (
    <picture>
      {mobileImageUrl && <source media="(max-width: 640px)" srcSet={mobileImageUrl} />}
      <img
        src={imageUrl}
        alt={alt}
        className={
          kind === "event" ? "plp-m-slide-img plp-m-slide-img--contain" : "plp-m-slide-img"
        }
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </picture>
  );
}
