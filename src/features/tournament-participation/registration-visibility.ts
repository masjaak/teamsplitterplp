export function canShowTournamentCard(roomOpen: boolean, registrationPolicy?: string): boolean {
  return roomOpen || registrationPolicy === "solo_v2" || registrationPolicy === "squad_v1";
}
