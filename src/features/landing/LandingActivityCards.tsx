import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { activityFrame, desktopActivityGeometry, shouldEnhanceActivity } from "./activityFrame";
import type { EditorialRecord, LandingEditorialCollection } from "./landingEditorialTypes";

const EMPTY_CARDS: EditorialRecord[] = [];

export function LandingActivityCards({
  collection,
  children,
}: {
  collection: LandingEditorialCollection<EditorialRecord>;
  children?: ReactNode;
}) {
  const cards = collection.status === "ready" ? collection.items : EMPTY_CARDS;

  const root = useRef<HTMLElement>(null);
  const composition = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const [keyboard, setKeyboard] = useState(false);

  useEffect(() => {
    const section = root.current;
    const stage = composition.current;
    const cardStack = stack.current;
    if (!section || !stage || !cardStack) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let request = 0;
    const elements = Array.from(
      stage.querySelectorAll<HTMLElement>(".plp-editorial-activity-card"),
    );
    const clear = () => {
      const focused = section.contains(document.activeElement)
        ? (document.activeElement as HTMLElement)
        : null;
      const before =
        section.dataset.enhanced === "true" ? focused?.getBoundingClientRect().top : undefined;
      section.dataset.enhanced = "false";
      section.style.removeProperty("--activity-travel");
      section.style.removeProperty("--activity-card-height");
      section.style.removeProperty("--activity-stack-height");
      for (const name of ["--activity-top", "--activity-stage", "--activity-card-min"])
        section.style.removeProperty(name);
      for (const element of elements) {
        element.style.removeProperty("transform");
        element.style.removeProperty("visibility");
        element.inert = false;
      }
      if (before !== undefined && focused)
        window.scrollBy(0, focused.getBoundingClientRect().top - before);
    };
    const draw = () => {
      request = 0;
      const maxHeight = Math.max(0, ...elements.map((element) => element.offsetHeight));
      const mobile = window.innerWidth < 960;
      const enabled = shouldEnhanceActivity(
        window.innerWidth,
        window.innerHeight,
        maxHeight,
        cards.length,
        keyboard,
        preference.matches,
      );
      if (!enabled) {
        clear();
        return;
      }
      section.dataset.enhanced = "true";
      const travel = window.innerHeight * (cards.length === 2 ? 1 : 1.6);
      const stackOffset = mobile ? Math.min(52, Math.max(24, window.innerHeight * 0.06)) : 52;
      const stackHeight =
        maxHeight + (mobile ? Math.max(0, Math.min(cards.length, 3) - 1) * stackOffset : 0);
      section.style.setProperty("--activity-travel", `${travel}px`);
      section.style.setProperty("--activity-card-height", `${maxHeight}px`);
      section.style.setProperty("--activity-stack-height", `${stackHeight}px`);
      const desktop = desktopActivityGeometry(window.innerHeight);
      section.style.setProperty("--activity-top", `${desktop.top}px`);
      section.style.setProperty("--activity-stage", `${desktop.stage}px`);
      section.style.setProperty("--activity-card-min", `${desktop.cardMin}px`);
      const copy = stage.querySelector<HTMLElement>(".plp-activity-copy");
      const mobileStart = copy
        ? copy.getBoundingClientRect().bottom +
          window.scrollY +
          Number.parseFloat(getComputedStyle(copy).marginBottom || "0")
        : 0;
      const p = mobile
        ? (window.scrollY - mobileStart + 16) / travel
        : (desktop.top - stage.parentElement!.getBoundingClientRect().top) / travel;
      const state = activityFrame(p, cards.length, mobile ? window.innerHeight : 760, stackOffset);
      elements.forEach((element, index) => {
        const pose = state.cards[index];
        element.style.transform = `translateY(${pose.y}px) rotate(${pose.rotation}deg)`;
        element.style.visibility = pose.visible ? "visible" : "hidden";
        element.inert = state.active !== index;
      });
    };
    const schedule = () => {
      if (!request) request = requestAnimationFrame(draw);
    };
    const observer = new ResizeObserver(schedule);
    elements.forEach((element) => observer.observe(element));
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    preference.addEventListener("change", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      preference.removeEventListener("change", schedule);
      clear();
    };
  }, [cards, keyboard]);

  const hasCards = collection.status === "ready" && cards.length > 0;

  return (
    <section
      ref={root}
      onFocusCapture={() => setKeyboard(true)}
      className="plp-editorial-section plp-activity-section"
      id="mabar"
      aria-labelledby="activity-title"
    >
      <span id="activity" />
      <span id="app" />
      <span id="upcoming-event" />
      <div className="plp-activity-track">
        <div ref={composition} className="plp-activity-composition">
          <div className="plp-activity-copy">
            <h2 id="activity-title">
              BEDA KOTA.
              <br />
              SATU ROOM.
            </h2>
            <p>
              Jarak boleh jauh.
              <br />
              Ajakan mabar tetap dekat.
            </p>
            {children}
            <nav aria-label="Tujuan kegiatan PLP" data-empty={!hasCards ? "true" : undefined}>
              {hasCards ? (
                cards.slice(0, 3).map((card) =>
                  card.destination ? (
                    <Link key={card.id} to={card.destination}>
                      {card.label}
                    </Link>
                  ) : null,
                )
              ) : (
                <Link to="/jadwal">Jadwal PLP</Link>
              )}
              <Link to="/profile">Player Passport</Link>
            </nav>
          </div>
          <div
            ref={stack}
            className="plp-activity-stack"
            data-stacked={Math.min(cards.length, 3) > 1}
          >
            {hasCards ? (
              cards.slice(0, 3).map((card) => <ActivityCard key={card.id} card={card} />)
            ) : (
              <ActivityCollectionState status={collection.status} />
            )}
          </div>
        </div>
      </div>
      {cards.length > 3 ? (
        <div className="plp-activity-continuation" aria-label="Kegiatan PLP lainnya">
          {cards.slice(3).map((card) => (
            <ActivityCard key={card.id} card={card} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function ActivityCollectionState({
  status,
}: {
  status: LandingEditorialCollection<EditorialRecord>["status"];
}) {
  const state = status === "ready" ? "empty" : status;
  const content = {
    loading: {
      title: "Memuat kegiatan PLP...",
      detail: "Kegiatan publik akan muncul di sini.",
    },
    error: {
      title: "Belum dapat memuat kegiatan PLP.",
      detail: "Jadwal PLP tetap bisa dibuka selama konten ini diperiksa.",
    },
    empty: {
      title: "Belum ada kegiatan terbit.",
      detail: "Kegiatan publik akan muncul di sini setelah tersedia.",
    },
  }[state];

  return (
    <div
      className="plp-activity-state"
      data-state={state}
      role={state === "error" ? "alert" : "status"}
    >
      <h3>{content.title}</h3>
      <p>{content.detail}</p>
    </div>
  );
}

function ActivityCard({ card }: { card: EditorialRecord }) {
  const [failed, setFailed] = useState(false);
  const content = (
    <>
      {card.imageUrl && !failed ? (
        <img
          src={card.imageUrl}
          alt={card.altText}
          width={520}
          height={293}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="plp-editorial-card-placeholder" role="img" aria-label={card.altText}>
          Visual kegiatan belum tersedia
        </div>
      )}
      <div>
        <h3>{card.label}</h3>
        <p>{card.description}</p>
        {card.destination ? (
          <span>
            {card.destination === "/jadwal"
              ? "Cari room mabar"
              : card.destination === "/turnamen"
                ? "Lihat turnamen PLP"
                : "Kenali kegiatan PLP"}
          </span>
        ) : null}
      </div>
    </>
  );

  return card.destination ? (
    <Link to={card.destination} className="plp-editorial-activity-card">
      {content}
    </Link>
  ) : (
    <article className="plp-editorial-activity-card">{content}</article>
  );
}
