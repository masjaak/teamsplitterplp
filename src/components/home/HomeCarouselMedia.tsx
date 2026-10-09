import { Link } from "@tanstack/react-router";
import { ArrowRight, Calendar, Crown } from "lucide-react";
import { useState } from "react";
import { isExternalHomepageHref } from "@/lib/homepage-slides";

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
    return (
      <div
        className={
          "absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center " +
          (kind === "event"
            ? "bg-[radial-gradient(circle_at_top,_rgba(91,145,255,0.28),_transparent_32%),linear-gradient(135deg,#132537_0%,#25466c_100%)]"
            : "bg-[radial-gradient(circle_at_top,_rgba(255,196,107,0.24),_transparent_34%),linear-gradient(135deg,#1b1826_0%,#3a2747_100%)]")
        }
      >
        {kind === "event" ? (
          <Calendar className="h-7 w-7 text-white/88" aria-hidden />
        ) : (
          <Crown className="h-7 w-7 text-amber-200" aria-hidden />
        )}
        <p className="max-w-xs text-sm font-semibold text-white/82">{fallbackLabel}</p>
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
          "absolute inset-0 h-full w-full " + (kind === "event" ? "object-contain" : "object-cover")
        }
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </picture>
  );
}

export function HomepageSlideCta({ href, label }: { href: string; label: string }) {
  const className =
    "mt-2.5 inline-flex w-fit items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white ring-1 ring-white/16 backdrop-blur-[2px] transition-colors hover:bg-white/16 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/55 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent sm:mt-3 sm:gap-2 sm:px-3 sm:py-1.5 sm:text-[12px] md:text-[13px]";

  if (isExternalHomepageHref(href)) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        data-home-slide-cta="true"
      >
        <span>{label}</span>
        <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden />
      </a>
    );
  }

  return (
    <Link to={href} className={className} data-home-slide-cta="true">
      <span>{label}</span>
      <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden />
    </Link>
  );
}
