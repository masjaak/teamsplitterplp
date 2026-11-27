// Synthetic /members rows (sanitized, invented names). Harness only.
const rows = [
  {
    mlbbNickname: "Nickname MLBB",
    role: "Mid",
    rank: "Mythical Honor",
    city: "Bandung",
    province: "Jawa Barat",
    status: "claimed",
    displayName: null,
  },
  {
    mlbbNickname: "Pak Roamer",
    role: "Roam",
    rank: "Legend",
    city: "Kota Bekasi",
    province: "Jawa Barat",
    status: "unclaimed",
    displayName: null,
  },
  {
    mlbbNickname: null,
    plpUsername: "member.panjang.sekali.namanya.untuk.cek.truncate",
    role: null,
    rank: null,
    city: null,
    province: "DKI Jakarta",
    status: "needs_review",
    displayName: null,
  },
  {
    mlbbNickname: "Gold Lane Senja",
    role: "Gold",
    rank: "Mythic",
    city: "Surabaya",
    province: "Jawa Timur",
    status: "inactive",
    displayName: null,
  },
];
export default {
  "memberDirectory:searchSafeMemberDatabaseRows": { total: 128, rows },
};
export function applyScenario(f: Record<string, unknown>, scenario: string) {
  if (scenario === "empty")
    f["memberDirectory:searchSafeMemberDatabaseRows"] = { total: 0, rows: [] };
}
