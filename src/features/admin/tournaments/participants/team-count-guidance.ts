/** Why teams cannot be formed yet and what to do, or null when the count fits exactly. */
export function teamCountGuidance(eligible: number, target: number, teamSize: number) {
  if (eligible === target) return null;
  const teams = `${Math.floor(target / teamSize)} team × ${teamSize}`;
  const diff = Math.abs(target - eligible);
  return eligible < target
    ? `Kurang ${diff} pemain eligible untuk ${teams}. Promosikan pemain dari waiting list, lengkapi profil pendaftar, atau turunkan jumlah team di Pengaturan.`
    : `Kelebihan ${diff} pemain eligible untuk ${teams}. Pindahkan ${diff} pemain ke waiting list atau naikkan kuota di Pengaturan.`;
}
