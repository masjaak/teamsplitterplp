export const PROFILE_ROLES = ["EXP", "Mid", "Jungle", "Gold", "Roam"] as const;
export const PROFILE_ROLE_LABELS = {
  EXP: "EXP Lane",
  Mid: "Mid Lane",
  Jungle: "Jungle",
  Gold: "Gold Lane",
  Roam: "Roam",
} as const;
export const PROFILE_RANKS = [
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;
// Sentinel value for "no selection" inside Radix Select. Empty string
// is reserved by Radix for "show placeholder" so we substitute this and
// strip it back to "" when storing in component state.
export const NONE_VALUE = "__none__";

export type ProfileFormValues = {
  displayName: string;
  plpUsername: string;
  discordUsername: string;
  whatsappName: string;
  ingameNickname: string;
  mobileLegendId: string;
  mlbbServer: string;
  mlbbId: string;
  mlbbServerId: string;
  mainRole: string;
  secondaryRole: string;
  currentRank: string;
  currentRankStars?: number;
  usualPlayTime: string;
  province: string;
  cityOrRegency: string;
  district: string;
  alreadyJoinedCommunityGroup: "yes" | "no";
  referralName: string;
  reasonToJoin: string;
  cultureConsent: boolean;
  notificationConsent: boolean;
  registrationMode: "solo" | "team";
  allowNotifications: boolean;
  maritalStatus?: string;
  eligibilityAttested?: boolean;
  hasChildren?: boolean;
  discoverySource?: string;
};

export type ProfileFormProps = {
  initial?: Partial<ProfileFormValues>;
  /** Called when the user submits valid data. Parent decides if this
   *  hits createProfile or updateProfile. Rejected submits stay in this form. */
  onSubmit: (values: ProfileFormValues) => Promise<void>;
  submitLabel?: string;
  submittingLabel?: string;
  submitErrorFallback?: string;
  staged?: boolean;
  onBack?: () => void;
  /** Edit mode: renders "Batal edit" next to the submit button. */
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Edit mode: Pen "Akun" fieldset, rendered before the actions. */
  accountSection?: React.ReactNode;
};
