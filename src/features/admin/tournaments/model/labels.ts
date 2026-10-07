export const formatTournamentLabel = (value: string) =>
  value
    .replaceAll("_to_", " → ")
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
