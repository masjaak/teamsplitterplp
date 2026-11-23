export function teamPair(teams, index) {
  if (!teams.length) throw new Error("Team inventory is empty");
  const pairs = Math.ceil(teams.length / 2);
  const cycle = Math.floor(index / pairs);
  const offset = teams.length % 2 ? cycle % teams.length : 0;
  const start = (index % pairs) * 2 + offset;
  return [teams[start % teams.length], teams[(start + 1) % teams.length]];
}

export function contain(width, height, availableWidth, availableHeight) {
  if (![width, height, availableWidth, availableHeight].every(n => Number.isFinite(n) && n > 0)) {
    throw new Error("Invalid logo or panel dimensions");
  }
  const scale = Math.min(availableWidth / width, availableHeight / height);
  return [width * scale, height * scale];
}
