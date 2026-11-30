import { describe, expect, it } from "vitest";
import type { MySquad } from "@/features/tournament-participation/SquadRegistrationForm";
import type {
  RoomTournamentSummary,
  TournamentParticipationView,
} from "@/features/tournament-participation/types";
import {
  deriveEventHubContext,
  type EventHubInput,
  type EventHubRecord,
  type EventHubState,
} from "./eventHubContext";

// ---------------------------------------------------------------------------
// State fixture. Every member-facing hub state, the inputs that produce it and
// the contextual action it exposes. Precedence (first match wins):
//   loading > no_tournament > invalid > signed-out non_participant > ineligible
//   > own registration (squad / solo) > pending_invitation > unregistered
//   > non_participant.
// Competition overlay: approved_participant | assigned_team become ongoing /
// completed only when the tournament is in that phase AND the published
// bracket contains the member's participant record.
// ---------------------------------------------------------------------------

const summary = (over: Partial<RoomTournamentSummary> = {}): RoomTournamentSummary => ({
  tournamentId: "t1",
  tournamentName: "Squad Clash",
  tournamentStatus: "registration_open",
  participantMode: "team",
  registrationPolicy: "squad_v1",
  registrationStatus: "open",
  registrationDeadline: null,
  teamGenerationExpectation: "not_required",
  ...over,
});

const member = (id: string) => ({ _id: id, ingameNickname: `nick-${id}` });
const squadRow = (
  over: Partial<NonNullable<Extract<MySquad, { eligible: true }>["squad"]>> = {},
) => ({
  _id: "sq1",
  name: "Kopi Susu",
  status: "draft" as const,
  consentModel: "invitation" as const,
  readiness: { accepted: 1, pending: 4, rejected: 0, expired: 0, total: 5, ready: false },
  invitations: [],
  logoUrl: null,
  logoStorageId: "logo",
  captain: member("me"),
  players: ["me", "a", "b", "c", "d"].map(member),
  substitutes: [member("e")],
  disputedCount: 0,
  isCaptain: true,
  ...over,
});
const squad = (over: Partial<Extract<MySquad, { eligible: true }>> = {}): MySquad => ({
  eligible: true,
  myProfileId: "me",
  rules: { activePlayers: 5, maxSubstitutes: 2 },
  capacity: 8,
  approvedCount: 2,
  canEdit: true,
  invitations: [],
  squad: null,
  ...over,
});
const invitation = (role: "player" | "substitute", status: "pending" | "expired" = "pending") => ({
  squadId: `inv-${role}`,
  squadName: "Teh Manis",
  logoUrl: null,
  captainName: "Kapten",
  eventName: "Squad Clash",
  matchAt: null,
  role,
  status,
  expiresAt: role === "player" ? 2000 : 1000,
});
const solo = (over: Partial<TournamentParticipationView> = {}): TournamentParticipationView => ({
  isLoggedIn: true,
  memberProfile: null,
  participant: null,
  preferredTeammates: [],
  assignedTeam: null,
  team: null,
  tournamentMode: "individual",
  participationMode: null,
  status: "not_joined",
  registrationPolicy: "solo_v2",
  canEdit: true,
  canLeave: false,
  ...over,
});
const record = (over: Partial<EventHubRecord> = {}): EventHubRecord => ({
  tournamentId: "t1",
  published: true,
  myParticipantId: "p-me",
  championParticipantId: null,
  squadRosters: [],
  ...over,
});
const unpublished = record({ published: false, myParticipantId: null });

type Row = {
  name: string;
  input: EventHubInput;
  state: EventHubState;
  action: string | null;
  registrationPanel?: boolean;
};

const STATE_FIXTURE: Row[] = [
  {
    name: "clerk still loading",
    input: { signedIn: undefined, summary: summary(), hub: undefined },
    state: "loading",
    action: null,
  },
  {
    name: "plain room without a canonical tournament",
    input: { signedIn: true, summary: null, hub: null },
    state: "no_tournament",
    action: null,
  },
  {
    name: "signed-out visitor while registration is open",
    input: { signedIn: false, summary: summary(), hub: null },
    state: "non_participant",
    action: "sign_in",
  },
  {
    name: "signed-out visitor after the bracket is published",
    input: {
      signedIn: false,
      summary: summary({ registrationStatus: "closed", tournamentStatus: "ongoing" }),
      hub: record({ myParticipantId: null }),
    },
    state: "non_participant",
    action: "view_bracket",
  },
  {
    name: "member without verified access",
    input: { signedIn: true, summary: summary(), squad: { eligible: false }, hub: unpublished },
    state: "ineligible",
    action: "open_profile",
  },
  {
    name: "unregistered member while squad registration is open",
    input: { signedIn: true, summary: summary(), squad: squad(), hub: unpublished },
    state: "unregistered",
    action: "register",
  },
  {
    name: "member who missed a closed registration",
    input: {
      signedIn: true,
      summary: summary({ registrationStatus: "closed", tournamentStatus: "registration_closed" }),
      squad: squad({ canEdit: false }),
      hub: unpublished,
    },
    state: "non_participant",
    action: null,
  },
  {
    name: "solo individual applicant",
    input: {
      signedIn: true,
      summary: summary({ registrationPolicy: "solo_v2", participantMode: "individual" }),
      solo: solo({ status: "joined", participationMode: "solo", rosterStatus: "pending" }),
      hub: unpublished,
    },
    state: "individual_applicant",
    action: "view_registration",
  },
  {
    name: "solo waitlisted applicant stays an applicant",
    input: {
      signedIn: true,
      summary: summary({ registrationPolicy: "solo_v2", participantMode: "individual" }),
      solo: solo({ status: "waitlisted", queueOrder: 3 }),
      hub: unpublished,
    },
    state: "individual_applicant",
    action: "view_registration",
  },
  {
    name: "squad PIC collecting confirmations",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({ squad: squadRow() }),
      hub: unpublished,
    },
    state: "squad_pic",
    action: "manage_squad",
  },
  {
    name: "accepted main player while other invitations remain pending",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({ squad: squadRow({ isCaptain: false, captain: member("cap") }) }),
      hub: unpublished,
    },
    state: "invited_main_player",
    action: "view_squad",
  },
  {
    name: "accepted substitute while other invitations remain pending",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({
        myProfileId: "e",
        squad: squadRow({ isCaptain: false, captain: member("cap") }),
      }),
      hub: unpublished,
    },
    state: "invited_substitute",
    action: "view_squad",
  },
  {
    name: "pending invitation awaiting the member's answer",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({ invitations: [invitation("player")] }),
      hub: unpublished,
    },
    state: "pending_invitation",
    action: "respond_invitation",
  },
  {
    name: "expired invitation only is not a pending invitation",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({ invitations: [invitation("player", "expired")] }),
      hub: unpublished,
    },
    state: "unregistered",
    action: "register",
  },
  {
    name: "squad finalized, waiting for admin review",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({ squad: squadRow({ status: "pending" }) }),
      hub: unpublished,
    },
    state: "pending_admin_review",
    action: "view_squad",
  },
  {
    name: "solo roster under admin review",
    input: {
      signedIn: true,
      summary: summary({ registrationPolicy: "solo_v2", participantMode: "team" }),
      solo: solo({ status: "joined", tournamentMode: "team", rosterStatus: "review" }),
      hub: unpublished,
    },
    state: "pending_admin_review",
    action: "view_registration",
  },
  {
    name: "squad rejected by admin",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({ squad: squadRow({ status: "rejected", rejectionReason: "Logo" }) }),
      hub: unpublished,
    },
    state: "squad_rejected",
    action: "view_squad",
  },
  {
    name: "approved squad before bracket publication",
    input: {
      signedIn: true,
      summary: summary({ registrationStatus: "closed", tournamentStatus: "registration_closed" }),
      squad: squad({ canEdit: false, squad: squadRow({ status: "approved" }) }),
      hub: unpublished,
    },
    state: "approved_participant",
    action: "view_squad",
    registrationPanel: true,
  },
  {
    name: "approved squad with a published bracket hides the registration panel",
    input: {
      signedIn: true,
      summary: summary({ registrationStatus: "closed", tournamentStatus: "ready" }),
      squad: squad({ canEdit: false, squad: squadRow({ status: "approved" }) }),
      hub: record(),
    },
    state: "approved_participant",
    action: "view_schedule",
    registrationPanel: false,
  },
  {
    name: "solo individual with locked roster",
    input: {
      signedIn: true,
      summary: summary({ registrationPolicy: "solo_v2", participantMode: "individual" }),
      solo: solo({ status: "joined", rosterStatus: "locked" }),
      hub: unpublished,
    },
    state: "approved_participant",
    action: "view_registration",
  },
  {
    name: "solo member assigned to a team",
    input: {
      signedIn: true,
      summary: summary({ registrationPolicy: "solo_v2", participantMode: "team" }),
      solo: solo({ status: "assigned", tournamentMode: "team", assignedTeam: "Tim Kopi" }),
      hub: unpublished,
    },
    state: "assigned_team",
    action: "view_registration",
  },
  {
    name: "ongoing tournament for an approved squad",
    input: {
      signedIn: true,
      summary: summary({ registrationStatus: "closed", tournamentStatus: "ongoing" }),
      squad: squad({ canEdit: false, squad: squadRow({ status: "approved" }) }),
      hub: record(),
    },
    state: "ongoing",
    action: "view_next_match",
    registrationPanel: false,
  },
  {
    name: "ongoing tournament for an assigned solo team member",
    input: {
      signedIn: true,
      summary: summary({
        registrationPolicy: "solo_v2",
        registrationStatus: "closed",
        tournamentStatus: "ongoing",
      }),
      solo: solo({ status: "assigned", tournamentMode: "team", assignedTeam: "Tim Kopi" }),
      hub: record(),
    },
    state: "ongoing",
    action: "view_next_match",
    registrationPanel: false,
  },
  {
    name: "completed tournament for a participant",
    input: {
      signedIn: true,
      summary: summary({ registrationStatus: "closed", tournamentStatus: "completed" }),
      squad: squad({ canEdit: false, squad: squadRow({ status: "approved" }) }),
      hub: record({ championParticipantId: "p-me" }),
    },
    state: "completed",
    action: "view_result",
    registrationPanel: false,
  },
  {
    name: "ongoing tournament without a published participant record stays approved",
    input: {
      signedIn: true,
      summary: summary({ registrationStatus: "closed", tournamentStatus: "ongoing" }),
      squad: squad({ canEdit: false, squad: squadRow({ status: "approved" }) }),
      hub: unpublished,
    },
    state: "approved_participant",
    action: "view_squad",
    registrationPanel: true,
  },
  {
    name: "spectator member during an ongoing tournament",
    input: {
      signedIn: true,
      summary: summary({ registrationStatus: "closed", tournamentStatus: "ongoing" }),
      squad: squad({ canEdit: false }),
      hub: record({ myParticipantId: null }),
    },
    state: "non_participant",
    action: "view_bracket",
  },
  // ---- invalid / ambiguous inputs are reported, never guessed -------------
  {
    name: "unknown tournament status",
    input: { signedIn: true, summary: summary({ tournamentStatus: "paused" }), hub: null },
    state: "invalid",
    action: null,
  },
  {
    name: "unknown squad status",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({ squad: squadRow({ status: "frozen" as never }) }),
      hub: unpublished,
    },
    state: "invalid",
    action: null,
  },
  {
    name: "member is neither PIC nor on the roster of their own squad",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({ myProfileId: "zz", squad: squadRow({ isCaptain: false }) }),
      hub: unpublished,
    },
    state: "invalid",
    action: null,
  },
  {
    name: "published participant record without any registration",
    input: {
      signedIn: true,
      summary: summary({ registrationStatus: "closed", tournamentStatus: "ongoing" }),
      squad: squad({ canEdit: false }),
      hub: record({ myParticipantId: "p-me" }),
    },
    state: "invalid",
    action: null,
  },
  {
    name: "hub record belongs to a different tournament",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad(),
      hub: record({ tournamentId: "other" }),
    },
    state: "invalid",
    action: null,
  },
  {
    name: "unknown solo registration status",
    input: {
      signedIn: true,
      summary: summary({ registrationPolicy: "solo_v2", participantMode: "individual" }),
      solo: solo({ status: "teleported" as never }),
      hub: unpublished,
    },
    state: "invalid",
    action: null,
  },
  {
    name: "held squad preserves role while awaiting admin review",
    input: {
      signedIn: true,
      summary: summary(),
      squad: squad({ squad: squadRow({ status: "held" as never }) }),
      hub: unpublished,
    },
    state: "squad_held",
    action: "view_squad",
  },
];

describe("deriveEventHubContext state fixture", () => {
  for (const row of STATE_FIXTURE) {
    it(`${row.name} -> ${row.state}`, () => {
      const context = deriveEventHubContext(row.input);
      expect(context.state).toBe(row.state);
      expect(context.action?.kind ?? null).toBe(row.action);
      if (row.registrationPanel !== undefined) {
        expect(context.showRegistrationPanel).toBe(row.registrationPanel);
      }
      if (context.state === "invalid") expect(context.reason).toBeTruthy();
    });
  }

  it("covers every declared hub state", () => {
    const covered = new Set(STATE_FIXTURE.map((row) => row.state));
    const declared: EventHubState[] = [
      "loading",
      "no_tournament",
      "non_participant",
      "unregistered",
      "ineligible",
      "individual_applicant",
      "squad_pic",
      "invited_main_player",
      "invited_substitute",
      "pending_invitation",
      "pending_admin_review",
      "squad_rejected",
      "squad_held",
      "approved_participant",
      "assigned_team",
      "ongoing",
      "completed",
      "invalid",
    ];
    expect([...covered].sort()).toEqual([...declared].sort());
  });
});

describe("deriveEventHubContext details", () => {
  it("reports the member's participation type", () => {
    const pic = deriveEventHubContext(STATE_FIXTURE[9].input);
    expect(pic.participationType).toBe("pic");
    const sub = deriveEventHubContext(STATE_FIXTURE[11].input);
    expect(sub.participationType).toBe("substitute");
    const main = deriveEventHubContext(STATE_FIXTURE[10].input);
    expect(main.participationType).toBe("main_player");
  });

  it("uses the earliest-expiring invitation when several are pending", () => {
    const context = deriveEventHubContext({
      signedIn: true,
      summary: summary(),
      squad: squad({ invitations: [invitation("player"), invitation("substitute")] }),
      hub: unpublished,
    });
    expect(context.state).toBe("pending_invitation");
    expect(context.invitationRole).toBe("substitute");
    expect(context.invitationCount).toBe(2);
  });

  it("does not expose a participant id before publication", () => {
    const context = deriveEventHubContext({
      signedIn: true,
      summary: summary(),
      squad: squad({ squad: squadRow({ status: "approved" }) }),
      hub: record({ published: false, myParticipantId: "p-me" }),
    });
    expect(context.myParticipantId).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Lifecycle transition table. The hub state is derived, so transitions are
// verified by replaying real member journeys through the derivation and
// asserting each consecutive pair is an allowed edge.
// ---------------------------------------------------------------------------
const ALLOWED: Record<string, EventHubState[]> = {
  unregistered: ["squad_pic", "pending_invitation", "individual_applicant", "non_participant"],
  pending_invitation: [
    "invited_main_player",
    "invited_substitute",
    "pending_admin_review",
    "approved_participant",
    "squad_held",
    "squad_rejected",
    "unregistered",
  ],
  squad_pic: [
    "pending_admin_review",
    "approved_participant",
    "squad_held",
    "squad_rejected",
    "unregistered",
  ],
  invited_main_player: [
    "pending_admin_review",
    "approved_participant",
    "squad_held",
    "squad_rejected",
    "unregistered",
  ],
  invited_substitute: [
    "pending_admin_review",
    "approved_participant",
    "squad_held",
    "squad_rejected",
    "unregistered",
  ],
  pending_admin_review: ["approved_participant", "squad_rejected", "squad_pic", "squad_held"],
  squad_held: ["pending_admin_review", "squad_pic", "approved_participant", "squad_rejected"],
  squad_rejected: ["squad_pic", "unregistered"],
  individual_applicant: ["pending_admin_review", "approved_participant", "assigned_team"],
  approved_participant: ["ongoing", "squad_held", "squad_rejected"],
  assigned_team: ["ongoing"],
  ongoing: ["completed"],
  completed: [],
};

function replay(steps: EventHubInput[]) {
  return steps.map((step) => deriveEventHubContext(step).state);
}

function expectAllowed(states: EventHubState[]) {
  for (let index = 1; index < states.length; index++) {
    expect(ALLOWED[states[index - 1]], `${states[index - 1]} -> ${states[index]}`).toContain(
      states[index],
    );
  }
}

describe("event hub lifecycle transitions", () => {
  it("squad PIC journey", () => {
    const closed = { registrationStatus: "closed" as const };
    const states = replay([
      { signedIn: true, summary: summary(), squad: squad(), hub: unpublished },
      { signedIn: true, summary: summary(), squad: squad({ squad: squadRow() }), hub: unpublished },
      {
        signedIn: true,
        summary: summary(),
        squad: squad({ squad: squadRow({ status: "pending" }) }),
        hub: unpublished,
      },
      {
        signedIn: true,
        summary: summary(closed),
        squad: squad({ squad: squadRow({ status: "approved" }) }),
        hub: unpublished,
      },
      {
        signedIn: true,
        summary: summary({ ...closed, tournamentStatus: "ongoing" }),
        squad: squad({ squad: squadRow({ status: "approved" }) }),
        hub: record(),
      },
      {
        signedIn: true,
        summary: summary({ ...closed, tournamentStatus: "completed" }),
        squad: squad({ squad: squadRow({ status: "approved" }) }),
        hub: record(),
      },
    ]);
    expect(states).toEqual([
      "unregistered",
      "squad_pic",
      "pending_admin_review",
      "approved_participant",
      "ongoing",
      "completed",
    ]);
    expectAllowed(states);
  });

  it("invited substitute journey", () => {
    const states = replay([
      {
        signedIn: true,
        summary: summary(),
        squad: squad({ invitations: [invitation("substitute")] }),
        hub: unpublished,
      },
      {
        signedIn: true,
        summary: summary(),
        squad: squad({ myProfileId: "e", squad: squadRow({ isCaptain: false }) }),
        hub: unpublished,
      },
      {
        signedIn: true,
        summary: summary(),
        squad: squad({
          myProfileId: "e",
          squad: squadRow({ isCaptain: false, status: "pending" }),
        }),
        hub: unpublished,
      },
    ]);
    expect(states).toEqual(["pending_invitation", "invited_substitute", "pending_admin_review"]);
    expectAllowed(states);
  });

  it("solo team-mode journey", () => {
    const soloSummary = summary({ registrationPolicy: "solo_v2" });
    const states = replay([
      {
        signedIn: true,
        summary: soloSummary,
        solo: solo({ tournamentMode: "team" }),
        hub: unpublished,
      },
      {
        signedIn: true,
        summary: soloSummary,
        solo: solo({ status: "joined", tournamentMode: "team" }),
        hub: unpublished,
      },
      {
        signedIn: true,
        summary: soloSummary,
        solo: solo({ status: "assigned", tournamentMode: "team", assignedTeam: "Tim" }),
        hub: unpublished,
      },
      {
        signedIn: true,
        summary: summary({ registrationPolicy: "solo_v2", tournamentStatus: "ongoing" }),
        solo: solo({ status: "assigned", tournamentMode: "team", assignedTeam: "Tim" }),
        hub: record(),
      },
    ]);
    expect(states).toEqual(["unregistered", "individual_applicant", "assigned_team", "ongoing"]);
    expectAllowed(states);
  });

  it("rejects an illegal jump in the table", () => {
    expect(ALLOWED.completed).not.toContain("ongoing");
    expect(ALLOWED.unregistered).not.toContain("approved_participant");
  });
});

describe("squad invitation dimensions", () => {
  it.each([
    ["player", "main_player"],
    ["substitute", "substitute"],
  ] as const)("pending %s invitation retains participation type %s", (role, participationType) => {
    const result = deriveEventHubContext({
      signedIn: true,
      summary: summary(),
      hub: unpublished,
      squad: squad({ invitations: [invitation(role)] }),
    });
    expect(result).toMatchObject({
      state: "pending_invitation",
      participationType,
      invitationStatus: "pending",
    });
  });

  it.each(["member", "admin"] as const)(
    "preserves %s confirmation independently from approval",
    (confirmationSource) => {
      const result = deriveEventHubContext({
        signedIn: true,
        summary: summary(),
        hub: unpublished,
        squad: squad({
          myProfileId: "a",
          squad: squadRow({
            isCaptain: false,
            status: "pending",
            invitations: [
              {
                profileId: "a",
                role: "player",
                status: "accepted",
                confirmationSource,
                expiresAt: 1000,
                displayName: "A",
              } as never,
            ],
          }),
        }),
      });
      expect(result).toMatchObject({
        state: "pending_admin_review",
        participationType: "main_player",
        invitationStatus: "accepted",
        confirmationSource,
      });
    },
  );

  it("does not invent confirmation for legacy rows without invitations", () => {
    const result = deriveEventHubContext({
      signedIn: true,
      summary: summary(),
      hub: unpublished,
      squad: squad({ squad: squadRow({ status: "approved", consentModel: "captain_confirmed" }) }),
    });
    expect(result.confirmationSource).toBeUndefined();
    expect(result.invitationStatus).toBeUndefined();
  });

  it("held squads cannot acquire competition state", () => {
    const result = deriveEventHubContext({
      signedIn: true,
      summary: summary({ tournamentStatus: "ongoing" }),
      hub: record({ myParticipantId: null }),
      squad: squad({ squad: squadRow({ status: "held" as never }) }),
    });
    expect(result.state).toBe("squad_held");
    expect(result.myParticipantId).toBeNull();
  });

  it("supports hold, resume, approve and reject journeys", () => {
    const step = (status: string): EventHubInput => ({
      signedIn: true,
      summary: summary(),
      hub: unpublished,
      squad: squad({ squad: squadRow({ status: status as never }) }),
    });
    const states = replay(
      ["pending", "held", "pending", "approved", "held", "rejected", "draft"].map(step),
    );
    expect(states).toEqual([
      "pending_admin_review",
      "squad_held",
      "pending_admin_review",
      "approved_participant",
      "squad_held",
      "squad_rejected",
      "squad_pic",
    ]);
    expectAllowed(states);
  });
});
