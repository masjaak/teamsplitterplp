import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const backupDir = "/Users/masjak/Documents/teamsplitterplp/tmp_backup";

function readJsonl(filePath) {
  try {
    const text = readFileSync(filePath, "utf-8");
    return text
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line));
  } catch (e) {
    console.error(`Error reading ${filePath}:`, e);
    return [];
  }
}

const allRooms = readJsonl(resolve(backupDir, "rooms/documents.jsonl"));
const allBrackets = readJsonl(resolve(backupDir, "brackets/documents.jsonl"));
const allMatches = readJsonl(resolve(backupDir, "bracketMatches/documents.jsonl"));
const allPlayers = readJsonl(resolve(backupDir, "players/documents.jsonl"));

// Filter by the two rooms
const roomCodes = ["afterbedtimemabar", "pakloginpakseason2"];

const rooms = allRooms.filter((r) => roomCodes.includes(r.roomCode));
const brackets = allBrackets.filter((b) => roomCodes.includes(b.roomCode));
const matches = allMatches.filter((m) => roomCodes.includes(m.roomCode));
const players = allPlayers.filter((p) => roomCodes.includes(p.roomCode));

const seedData = {
  rooms,
  brackets,
  matches,
  players,
};

const outputPath = resolve("/Users/masjak/Documents/teamsplitterplp/convex/seedData.ts");
writeFileSync(
  outputPath,
  `// Auto-generated seed data from production backup.
export const SEED_DATA = ${JSON.stringify(seedData, null, 2)};
`,
  "utf-8",
);

console.log("Seed data generated at convex/seedData.ts");
console.log(`Rooms: ${rooms.length}`);
console.log(`Brackets: ${brackets.length}`);
console.log(`Matches: ${matches.length}`);
console.log(`Players: ${players.length}`);
