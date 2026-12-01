export async function previewTournamentMatchSchedule(args: { scheduledAt: number | null }) {
  return {
    scheduledAt: args.scheduledAt,
    scheduleRevision: 4,
    requiresPastConfirmation: false,
    conflicts:
      new URLSearchParams(location.search).get("state") === "conflict"
        ? ["Peserta bertanding pada slot lain."]
        : [],
    warnings: ["Lawan masih TBD; validasi ulang setelah slot terisi."],
  };
}
export async function setTournamentMatchSchedule() {
  if (new URLSearchParams(location.search).get("state") === "save-error")
    throw new Error("Jadwal berubah, tinjau ulang.");
  window.dispatchEvent(new Event("fixture-schedule-saved"));
  return {};
}
