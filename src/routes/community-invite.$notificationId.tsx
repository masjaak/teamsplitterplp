import { useUser } from "@clerk/tanstack-react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { useEffect, useRef, useState } from "react";
import { isSafeNotificationId } from "../lib/notification-center";

export const Route = createFileRoute("/community-invite/$notificationId")({
  head: () => ({ meta: [{ title: "Membuka Undangan Komunitas — Pak Login Pak" }] }),
  component: CommunityInviteResolverPage,
});

function CommunityInviteResolverPage() {
  const { notificationId } = Route.useParams();
  const { user, isLoaded } = useUser();
  const resolveInvite = useMutation(anyApi.communityInviteCampaigns.resolveInvite);
  const started = useRef(false);
  const [state, setState] = useState<"loading" | "unavailable">("loading");

  useEffect(() => {
    if (!isLoaded || !user || !isSafeNotificationId(notificationId) || started.current) return;
    started.current = true;
    void resolveInvite({ notificationId })
      .then(({ inviteUrl }) => {
        // This route is opened in a new tab by Inbox, so the resolved URL
        // never replaces the application tab or appears in initial HTML.
        window.location.replace(inviteUrl);
      })
      .catch(() => setState("unavailable"));
  }, [isLoaded, notificationId, resolveInvite, user]);

  if (!isLoaded) {
    return (
      <main className="page-shell calm overflow-x-hidden">
        <div className="page-frame mx-auto max-w-md py-12">
          <section className="soft-card p-6 text-center text-sm text-[var(--ink-secondary)]">
            Memeriksa undangan komunitas…
          </section>
        </div>
      </main>
    );
  }

  if (!user || !isSafeNotificationId(notificationId) || state === "unavailable") {
    return (
      <main className="page-shell calm overflow-x-hidden">
        <div className="page-frame mx-auto max-w-md py-12">
          <section className="soft-card p-6 text-center">
            <h1 className="text-lg font-bold text-[var(--ink)]">Undangan tidak tersedia.</h1>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Link ini sudah tidak aktif atau tidak tersedia untuk akunmu.
            </p>
            <Link to="/inbox" className="soft-button-secondary mt-5 inline-flex min-h-11 items-center">
              Kembali ke Inbox
            </Link>
          </section>
        </div>
      </main>
    );
  }

  if (state === "loading") {
    return (
      <main className="page-shell calm overflow-x-hidden">
        <div className="page-frame mx-auto max-w-md py-12">
          <section className="soft-card p-6 text-center text-sm text-[var(--ink-secondary)]">
            Memeriksa undangan komunitas…
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="page-shell calm overflow-x-hidden">
      <div className="page-frame mx-auto max-w-md py-12">
        <section className="soft-card p-6 text-center">
          <h1 className="text-lg font-bold text-[var(--ink)]">Undangan tidak tersedia.</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Link ini sudah tidak aktif atau tidak tersedia untuk akunmu.
          </p>
          <Link to="/inbox" className="soft-button-secondary mt-5 inline-flex min-h-11 items-center">
            Kembali ke Inbox
          </Link>
        </section>
      </div>
    </main>
  );
}
