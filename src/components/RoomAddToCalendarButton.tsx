// Phase 4a + Phase 10 — wrapper that pairs the pure
// AddToCalendarButton with engagement logging. Keeps the base button
// dependency-free; this wrapper imports Convex + Clerk and fires a
// `logCalendarEngagement` mutation on each tap. Hidden silently for
// guests.

import { useUser } from "@clerk/tanstack-react-start";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { AddToCalendarButton } from "./AddToCalendarButton";
import type { CalendarEvent } from "@/lib/calendar";

export function RoomAddToCalendarButton({
  event,
  roomId,
  variant,
  className,
}: {
  event: CalendarEvent | null;
  roomId: string;
  variant?: "primary" | "ghost" | "icon";
  className?: string;
}) {
  const { user } = useUser();
  const log = useMutation(anyApi.playerHistory.logCalendarEngagement);

  return (
    <AddToCalendarButton
      event={event}
      variant={variant}
      className={className}
      onLogged={(format) => {
        if (!user) return;
        // Fire-and-forget — best effort, never block the UX.
        log({
          clerkUserId: user.id,
          roomId: roomId as never,
          format,
        }).catch(() => {});
      }}
    />
  );
}
