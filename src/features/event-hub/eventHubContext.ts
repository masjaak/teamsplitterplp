// Member Event Hub context: one pure derivation from authoritative reads.
// The state fixture and transition table live in eventHubContext.test.ts.
import type {
  InviteStatus,
  MySquad,
} from "@/features/tournament-participation/SquadRegistrationForm";
import type {
  RoomTournamentSummary,
  TournamentParticipationView,
} from "@/features/tournament-participation/types";

/** Shape returned by `memberEventHub.getForRoom`. */
export type PublishedSquadRoster = {
  participantId: string;
  name: string;
  logoUrl: string | null;
  picName: string;
  players: string[];
  substitutes: string[];
};
export type EventHubRecord = {
  tournamentId: string;
  published: boolean;
  myParticipantId: string | null;
  championParticipantId: string | null;
  squadRosters: PublishedSquadRoster[];
};

export type EventHubState =
  | "loading"
  | "no_tournament"
  | "non_participant"
  | "unregistered"
  | "ineligible"
  | "individual_applicant"
  | "squad_pic"
  | "invited_main_player"
  | "invited_substitute"
  | "pending_invitation"
  | "pending_admin_review"
  | "squad_rejected"
  | "squad_held"
  | "approved_participant"
  | "assigned_team"
  | "ongoing"
  | "completed"
  | "invalid";

export type ParticipationType = "pic" | "main_player" | "substitute" | "individual" | "team_member";

export type HubActionKind =
  | "sign_in"
  | "register"
  | "open_profile"
  | "respond_invitation"
  | "manage_squad"
  | "view_squad"
  | "view_registration"
  | "view_schedule"
  | "view_next_match"
  | "view_result"
  | "view_bracket";

export type HubAction = { kind: HubActionKind; label: string; href: string };

export type EventHubInput = {
  /** undefined while Clerk is loading. */
  signedIn: boolean | undefined;
  summary: RoomTournamentSummary | null | undefined;
  /** squad_v1 only: `tournamentSquads.getMine`. */
  squad?: MySquad;
  /** Other policies: `tournamentParticipation.getMyTournamentParticipation`. */
  solo?: TournamentParticipationView;
  hub: EventHubRecord | null | undefined;
};

export type EventHubContext = {
  state: EventHubState;
  participationType: ParticipationType | null;
  myParticipantId: string | null;
  invitationRole?: "player" | "substitute";
  invitationCount?: number;
  invitationStatus?: InviteStatus;
  confirmationSource?: "member" | "admin" | null;
  action: HubAction | null;
  showRegistrationPanel: boolean;
  reason?: string;
};

export const HUB_ANCHORS = {
  registration: "#event-registration",
  schedule: "#event-schedule",
  result: "#event-result",
  bracket: "#tournament-bracket",
} as const;

const ACTIONS: Record<HubActionKind, HubAction> = {
  sign_in: { kind: "sign_in", label: "Masuk untuk daftar", href: HUB_ANCHORS.registration },
  register: { kind: "register", label: "Daftar sekarang", href: HUB_ANCHORS.registration },
  open_profile: { kind: "open_profile", label: "Buka profil", href: "/profile" },
  respond_invitation: {
    kind: "respond_invitation",
    label: "Jawab undangan",
    href: HUB_ANCHORS.registration,
  },
  manage_squad: { kind: "manage_squad", label: "Kelola squad", href: HUB_ANCHORS.registration },
  view_squad: { kind: "view_squad", label: "Lihat squad", href: HUB_ANCHORS.registration },
  view_registration: {
    kind: "view_registration",
    label: "Lihat pendaftaran",
    href: HUB_ANCHORS.registration,
  },
  view_schedule: { kind: "view_schedule", label: "Lihat jadwal", href: HUB_ANCHORS.schedule },
  view_next_match: {
    kind: "view_next_match",
    label: "Lihat match berikutnya",
    href: HUB_ANCHORS.schedule,
  },
  view_result: { kind: "view_result", label: "Lihat hasil", href: HUB_ANCHORS.result },
  view_bracket: { kind: "view_bracket", label: "Lihat bracket", href: HUB_ANCHORS.bracket },
};

const REGISTRATION_PHASE = ["registration_open", "registration_closed", "ready"];
const KNOWN_TOURNAMENT_STATUS = [...REGISTRATION_PHASE, "ongoing", "completed"];
const SQUAD_STATUS = ["draft", "pending", "held", "approved", "rejected"];
const SOLO_STATUS = [
  "guest",
  "missing_profile",
  "not_joined",
  "joined",
  "waitlisted",
  "assigned",
  "cancelled",
];

type Base = Omit<EventHubContext, "showRegistrationPanel" | "myParticipantId" | "action"> & {
  action?: HubAction | null;
};

const make = (
  state: EventHubState,
  action: HubActionKind | null,
  extra: Partial<EventHubContext> = {},
): Base => ({
  state,
  participationType: null,
  action: action ? ACTIONS[action] : null,
  ...extra,
});

const invalid = (reason: string): EventHubContext => ({
  state: "invalid",
  participationType: null,
  myParticipantId: null,
  action: null,
  showRegistrationPanel: true,
  reason,
});

export function deriveEventHubContext(input: EventHubInput): EventHubContext {
  const { summary, hub } = input;
  const loading: EventHubContext = {
    state: "loading",
    participationType: null,
    myParticipantId: null,
    action: null,
    showRegistrationPanel: true,
  };
  if (input.signedIn === undefined || summary === undefined || hub === undefined) return loading;
  if (summary === null) return { ...loading, state: "no_tournament" };
  if (!KNOWN_TOURNAMENT_STATUS.includes(summary.tournamentStatus)) {
    return invalid(`Status turnamen tidak dikenal: ${summary.tournamentStatus}`);
  }
  if (hub && summary.tournamentId && hub.tournamentId !== summary.tournamentId) {
    return invalid("Data hub berasal dari turnamen lain.");
  }

  const published = hub?.published === true;
  const myParticipantId = published ? (hub?.myParticipantId ?? null) : null;
  const registrationOpen = summary.registrationStatus === "open";

  if (!input.signedIn) {
    return finish(
      make("non_participant", registrationOpen ? "sign_in" : published ? "view_bracket" : null),
      null,
      registrationOpen,
    );
  }

  let base: Base | EventHubContext;
  if (summary.registrationPolicy === "squad_v1") {
    if (input.squad === undefined) return loading;
    base = fromSquad(input.squad, registrationOpen, published);
  } else {
    if (input.solo === undefined) return loading;
    base = fromSolo(input.solo, summary, registrationOpen, published, myParticipantId);
  }
  if (base.state === "invalid") return base as EventHubContext;

  const competing = base.state === "approved_participant" || base.state === "assigned_team";
  if (myParticipantId && !competing) {
    return invalid("Ada data peserta terbit tanpa pendaftaran yang cocok.");
  }
  if (competing && myParticipantId) {
    if (summary.tournamentStatus === "ongoing") {
      base = { ...base, state: "ongoing", action: ACTIONS.view_next_match };
    } else if (summary.tournamentStatus === "completed") {
      base = { ...base, state: "completed", action: ACTIONS.view_result };
    } else {
      base = { ...base, action: ACTIONS.view_schedule };
    }
  }
  return finish(base, myParticipantId, registrationOpen);
}

function finish(base: Base, myParticipantId: string | null, registrationOpen: boolean) {
  return {
    ...base,
    action: base.action ?? null,
    myParticipantId,
    // A published competitor gets one "my squad/team" surface: the hub card.
    showRegistrationPanel: !(myParticipantId && !registrationOpen),
  } as EventHubContext;
}

function fromSquad(
  mine: MySquad,
  registrationOpen: boolean,
  published: boolean,
): Base | EventHubContext {
  if (!mine.eligible) return make("ineligible", "open_profile");
  const squad = mine.squad;
  if (squad) {
    if (!SQUAD_STATUS.includes(squad.status)) {
      return invalid(`Status squad tidak dikenal: ${squad.status}`);
    }
    const type: ParticipationType | null = squad.isCaptain
      ? "pic"
      : squad.players.some((row) => row._id === mine.myProfileId)
        ? "main_player"
        : squad.substitutes.some((row) => row._id === mine.myProfileId)
          ? "substitute"
          : null;
    if (!type) return invalid("Member tidak tercatat sebagai PIC atau pemain squad ini.");
    const role = type === "main_player" ? "player" : type === "substitute" ? "substitute" : null;
    const invite = [...squad.invitations]
      .reverse()
      .find((row) => row.profileId === mine.myProfileId && (!role || row.role === role));
    const extra = {
      participationType: type,
      invitationStatus: invite?.status,
      confirmationSource: invite?.confirmationSource,
    };
    if (squad.status === "held") return make("squad_held", "view_squad", extra);
    if (squad.status === "pending") return make("pending_admin_review", "view_squad", extra);
    if (squad.status === "rejected") return make("squad_rejected", "view_squad", extra);
    if (squad.status === "approved") return make("approved_participant", "view_squad", extra);
    if (type === "pic") return make("squad_pic", "manage_squad", extra);
    return make(
      type === "main_player" ? "invited_main_player" : "invited_substitute",
      "view_squad",
      extra,
    );
  }
  const pending = mine.invitations
    .filter((row) => row.status === "pending")
    .sort((a, b) => a.expiresAt - b.expiresAt);
  if (pending.length > 0) {
    return make("pending_invitation", "respond_invitation", {
      participationType: pending[0].role === "player" ? "main_player" : "substitute",
      invitationStatus: pending[0].status,
      invitationRole: pending[0].role,
      invitationCount: pending.length,
    });
  }
  if (registrationOpen && mine.canEdit) return make("unregistered", "register");
  return make("non_participant", published ? "view_bracket" : null);
}

function fromSolo(
  view: TournamentParticipationView,
  summary: RoomTournamentSummary,
  registrationOpen: boolean,
  published: boolean,
  myParticipantId: string | null,
): Base | EventHubContext {
  if (!SOLO_STATUS.includes(view.status)) {
    return invalid(`Status pendaftaran tidak dikenal: ${view.status}`);
  }
  const team = (view.tournamentMode ?? summary.participantMode) === "team";
  const extra = { participationType: (team ? "team_member" : "individual") as ParticipationType };
  switch (view.status) {
    case "missing_profile":
      return make("ineligible", "open_profile");
    case "assigned":
      return make("assigned_team", "view_registration", extra);
    case "joined":
    case "waitlisted":
      if (view.status === "joined" && view.rosterStatus === "review") {
        return make("pending_admin_review", "view_registration", extra);
      }
      // Legacy individual rooms have no roster lock; a published participant is approval.
      if (
        view.status === "joined" &&
        !team &&
        (view.rosterStatus === "locked" || myParticipantId)
      ) {
        return make("approved_participant", "view_registration", extra);
      }
      return make("individual_applicant", "view_registration", extra);
    default:
      if (registrationOpen && view.canEdit) return make("unregistered", "register");
      return make("non_participant", published ? "view_bracket" : null);
  }
}
