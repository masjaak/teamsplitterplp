export type SafeRow = {
  _id: string;
  displayName: string | null;
  plpUsername: string | null;
  mlbbNickname: string | null;
  mlbbId: string | null;
  role: string | null;
  rank: string | null;
  emailMasked: string | null;
  status: string;
};

export type LinkStatus =
  | { state: "manual_profile" }
  | { state: "already_linked"; linkedRow: SafeRow }
  | { state: "pending_claim"; claimedRow: SafeRow | null; matchReason: string }
  | { state: "claim_rejected" }
  | {
      state: "auto_link_available";
      autoLinkRow: SafeRow;
      matchReason: string;
      confidence: string;
    }
  | { state: "claim_candidates"; candidates: SafeRow[] };
