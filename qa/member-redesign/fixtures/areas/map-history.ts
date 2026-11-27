// Synthetic map aggregates and history for the Map/History screens. Harness only.
const city = (name: string, province: string, count: number, lat: number, lng: number) => ({
  city: name,
  province,
  count,
  lat,
  lng,
  members: [],
});
const cities = [
  city("Bekasi", "Jawa Barat", 59, -6.24, 106.99),
  city("Tangerang Selatan", "Banten", 32, -6.29, 106.71),
  city("Depok", "Jawa Barat", 28, -6.4, 106.82),
  city("Jakarta Selatan", "DKI Jakarta", 26, -6.26, 106.81),
  city("Tangerang", "Banten", 25, -6.18, 106.63),
  city("Bandung", "Jawa Barat", 21, -6.91, 107.61),
  city("Surabaya", "Jawa Timur", 18, -7.25, 112.75),
  city("Malang", "Jawa Timur", 12, -7.98, 112.63),
  city("Pekanbaru", "Riau", 9, 0.51, 101.45),
  city("Balikpapan", "Kalimantan Timur", 7, -1.27, 116.83),
  city("Makassar", "Sulawesi Selatan", 6, -5.15, 119.43),
  city("Badung", "Bali", 4, -8.58, 115.18),
];
const at = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 5);
const tournament = (id: string, name: string, lifecycle: string, created: number, extra = {}) => ({
  key: id,
  type: "tournament",
  timestamp: created,
  data: {
    _id: id,
    tournamentId: `t-${id}`,
    roomCode: `R${id}`,
    tournamentName: name,
    seasonLabel: "Season 3",
    teamName: "Peserta disamarkan",
    rosterSnapshot: [],
    playerNameSnapshot: "Peserta",
    mlbbNicknameSnapshot: "Nickname",
    role: "Mid",
    achievementLabels: [],
    createdAt: created,
    participantMode: "individual",
    lifecycle,
    ...extra,
  },
});
const match = (id: string, tid: string, round: string, sf: number, sa: number, result: string) => ({
  key: id,
  type: "match",
  timestamp: at(2026, 8, 17),
  data: {
    _id: id,
    tournamentId: tid,
    roomCode: "R2",
    matchId: id,
    teamName: "Kamu",
    opponentTeamName: "Lawan disamarkan",
    roundLabel: round,
    bracketStage: "upper",
    matchDate: at(2026, 8, 17),
    scoreFor: sf,
    scoreAgainst: sa,
    result,
    tournamentName: "TURNAMEN 17 AGUSTUS",
  },
});

export default {
  "distributionSnapshots:listAll": [],
  "memberDirectory:getLiveMemberDistribution": {
    // Full live shape so the public /distribution-map renders too (synthetic counts).
    sourceVersion: "fixture",
    sourceFingerprint: "fixture",
    latestSourceUpdatedAt: at(2026, 11, 14),
    totalMembers: cities.reduce((n, c) => n + c.count, 0),
    verifiedMemberCount: cities.reduce((n, c) => n + c.count, 0),
    provinces: [],
    generatedAt: at(2026, 11, 14),
    totalCities: cities.length,
    totalProvinces: 8,
    cities,
  },
  "playerHistory:getPlayerHistoryPage": {
    items: [
      tournament("1", "testroom", "registered", at(2026, 10, 18), {
        participantMode: "room",
        role: "Midlaner",
      }),
      tournament("2", "TURNAMEN 17 AGUSTUS", "completed", at(2026, 8, 17), {
        achievementLabels: ["MVP Round 1"],
      }),
      tournament("3", "Kopdar Season 2", "completed", at(2025, 12, 6), {
        placement: 1,
        resultLabel: "Champion",
      }),
      match("m2", "t-2", "Round 2", 0, 1, "loss"),
      match("m1", "t-2", "Round 1", 1, 0, "win"),
    ],
    nextCursor: "c2",
    hasMore: true,
  },
};

export function applyScenario(f: Record<string, unknown>, scenario: string) {
  if (scenario !== "empty") return;
  f["memberDirectory:getLiveMemberDistribution"] = {
    generatedAt: 0,
    totalCities: 0,
    totalProvinces: 0,
    cities: [],
  };
  f["playerHistory:getPlayerHistoryPage"] = { items: [], nextCursor: null, hasMore: false };
}
