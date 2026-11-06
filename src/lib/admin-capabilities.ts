export const ADMIN_CAPABILITIES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "tournament_management", label: "Tournament Management" },
  { id: "member_review", label: "Review & Approve Member" },
  { id: "member_delete", label: "Delete Member" },
  { id: "member_database", label: "Database Member" },
  { id: "announcements", label: "Announcements" },
  { id: "review_approval", label: "Review Approval" },
  { id: "merch", label: "Merch Management" },
  { id: "community_settings", label: "Community Settings" },
  { id: "landing_assets", label: "Landing Assets" },
  { id: "backup", label: "Backup" },
  { id: "hermes_ops", label: "Hermes Ops" },
  { id: "analytics", label: "Analytics" },
  { id: "player_badges", label: "Player Badges" },
  { id: "team_management", label: "Team Management" },
  { id: "bracket_match", label: "Bracket Match" },
  { id: "admin_management", label: "Admin Management" },
] as const;

export type AdminCapability = (typeof ADMIN_CAPABILITIES)[number]["id"];
