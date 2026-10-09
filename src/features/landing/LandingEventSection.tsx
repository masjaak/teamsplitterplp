import { Link } from "@tanstack/react-router";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import {
  UpcomingEventCarousel,
  type PublicUpcomingEventSlide,
} from "@/features/upcoming-events/UpcomingEventCarousel";

export function LandingEventSection({
  safeUpcomingEventSlides,
  loading,
}: {
  safeUpcomingEventSlides: PublicUpcomingEventSlide[];
  loading: boolean;
}) {
  const event = safeUpcomingEventSlides[0];
  return (
    <section className="plp-public-section plp-event-section" id="upcoming-event">
      <div className="plp-public-container plp-event-stage">
        <div className="plp-event-copy">
          <p className="plp-public-eyebrow">Next event / coming soon</p>
          <h2>Agenda komunitas yang sudah punya tempat.</h2>
          <p>Banner, status, dan detail event di bawah ini mengikuti data yang dipasang admin.</p>
          {event ? (
            <div className="plp-event-meta">
              <span>{event.label}</span>
              <span>{safeUpcomingEventSlides.length} agenda publik</span>
            </div>
          ) : (
            <div className="plp-event-empty-note">
              {loading ? "Memuat agenda..." : "Coming Soon — admin belum publish event berikutnya."}
            </div>
          )}
          <Link to="/upcoming-event" className="plp-public-text-link">
            Buka halaman event <ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <div className="plp-event-media">
          {event ? (
            <UpcomingEventCarousel slides={safeUpcomingEventSlides} loading={loading} />
          ) : (
            <div className="plp-event-coming-soon">
              <CalendarDays className="h-6 w-6" aria-hidden />
              <strong>{loading ? "Memuat event PLP" : "Coming Soon"}</strong>
              <span>Agenda berikutnya tampil setelah dipublikasikan admin.</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
